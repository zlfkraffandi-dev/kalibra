//! Warna yang tidak bisa lewat gamma ramp (ramp = per kanal, tidak bisa mencampur kanal):
//! - Vibrance: Digital Vibrance driver NVIDIA (NVAPI), per monitor.
//! - Saturasi: matriks warna layar penuh Windows (Magnification API), semua monitor,
//!   aktif selama proses Kalibra berjalan.

use serde::Serialize;
use std::ffi::{c_void, CString};
use std::sync::{mpsc, Mutex, OnceLock};
use windows::core::{s, w};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::UI::Magnification::{MagInitialize, MagSetFullscreenColorEffect, MAGCOLOREFFECT};

// ---------- NVAPI ----------
// ID fungsi nvapi_QueryInterface (dipakai luas oleh alat seperti vibranceGUI).
const ID_INITIALIZE: u32 = 0x0150_E828;
const ID_GET_DISPLAY_HANDLE: u32 = 0x35C2_9134; // NvAPI_GetAssociatedNvidiaDisplayHandle
const ID_GET_DVC_INFO_EX: u32 = 0x0E45_002D;
const ID_SET_DVC_LEVEL_EX: u32 = 0x4A82_C2B1;

#[repr(C)]
#[derive(Default, Clone, Copy)]
struct DvcInfoEx { version: u32, current: i32, min: i32, max: i32, default: i32 }
const DVC_EX_VERSION: u32 = std::mem::size_of::<DvcInfoEx>() as u32 | (1 << 16);

type QueryFn = unsafe extern "C" fn(u32) -> *const c_void;
type InitFn = unsafe extern "C" fn() -> i32;
type HandleFn = unsafe extern "C" fn(*const i8, *mut *mut c_void) -> i32;
type DvcFn = unsafe extern "C" fn(*mut c_void, u32, *mut DvcInfoEx) -> i32;

struct Nv { get_handle: HandleFn, get_dvc: DvcFn, set_dvc: DvcFn }
unsafe impl Send for Nv {}
unsafe impl Sync for Nv {}

fn nv() -> Option<&'static Nv> {
    static NV: OnceLock<Option<Nv>> = OnceLock::new();
    NV.get_or_init(|| unsafe {
        let lib = LoadLibraryW(w!("nvapi64.dll")).ok()?;
        let q: QueryFn = std::mem::transmute(GetProcAddress(lib, s!("nvapi_QueryInterface"))?);
        let get = |id| { let p = q(id); (!p.is_null()).then_some(p) };
        let init: InitFn = std::mem::transmute(get(ID_INITIALIZE)?);
        if init() != 0 { return None; }
        Some(Nv {
            get_handle: std::mem::transmute(get(ID_GET_DISPLAY_HANDLE)?),
            get_dvc: std::mem::transmute(get(ID_GET_DVC_INFO_EX)?),
            set_dvc: std::mem::transmute(get(ID_SET_DVC_LEVEL_EX)?),
        })
    }).as_ref()
}

#[derive(Serialize)]
pub struct Vibrance { pub current: i32, pub min: i32, pub max: i32, pub default: i32 }

fn handle(n: &Nv, device: &str) -> Result<*mut c_void, String> {
    let name = CString::new(device).map_err(|e| e.to_string())?;
    let mut h = std::ptr::null_mut();
    match unsafe { (n.get_handle)(name.as_ptr(), &mut h) } {
        0 => Ok(h),
        e => Err(format!("Monitor ini tidak terhubung ke GPU NVIDIA (kode {e})")),
    }
}

pub fn get_vibrance(device: &str) -> Result<Vibrance, String> {
    let n = nv().ok_or("Vibrance butuh GPU NVIDIA")?;
    let h = handle(n, device)?;
    let mut i = DvcInfoEx { version: DVC_EX_VERSION, ..Default::default() };
    match unsafe { (n.get_dvc)(h, 0, &mut i) } {
        0 => Ok(Vibrance { current: i.current, min: i.min, max: i.max, default: i.default }),
        e => Err(format!("Driver NVIDIA menolak membaca vibrance (kode {e})")),
    }
}

pub fn set_vibrance(device: &str, level: i32) -> Result<(), String> {
    let n = nv().ok_or("Vibrance butuh GPU NVIDIA")?;
    let h = handle(n, device)?;
    let cur = get_vibrance(device)?;
    let mut i = DvcInfoEx { version: DVC_EX_VERSION, current: level.clamp(cur.min, cur.max), ..Default::default() };
    match unsafe { (n.set_dvc)(h, 0, &mut i) } {
        0 => Ok(()),
        e => Err(format!("Driver NVIDIA menolak mengubah vibrance (kode {e})")),
    }
}

// ---------- Saturasi (Magnification API) ----------
/// Matriks 5x5 (vektor baris [r g b a 1] x M), saturasi dengan bobot luma Rec.709: abu-abu tetap abu-abu.
pub fn saturation_matrix(s: f32) -> [f32; 25] {
    let (lr, lg, lb) = (0.2126 * (1.0 - s), 0.7152 * (1.0 - s), 0.0722 * (1.0 - s));
    [
        lr + s, lr, lr, 0.0, 0.0,
        lg, lg + s, lg, 0.0, 0.0,
        lb, lb, lb + s, 0.0, 0.0,
        0.0, 0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 0.0, 1.0,
    ]
}

/// Magnification API terikat ke thread yang memanggil MagInitialize, jadi satu thread khusus
/// memegangnya dan menerima permintaan lewat channel.
pub fn set_saturation(s: f32) -> Result<(), String> {
    type Req = (f32, mpsc::Sender<Result<(), String>>);
    static TX: OnceLock<Mutex<mpsc::Sender<Req>>> = OnceLock::new();
    let tx = TX.get_or_init(|| {
        let (tx, rx) = mpsc::channel::<Req>();
        std::thread::spawn(move || {
            let ok = unsafe { MagInitialize().as_bool() };
            for (s, reply) in rx {
                let r = if !ok { Err("Magnification API Windows tidak tersedia".into()) } else {
                    let e = MAGCOLOREFFECT { transform: saturation_matrix(s.clamp(0.0, 2.0)) };
                    if unsafe { MagSetFullscreenColorEffect(&e).as_bool() } { Ok(()) } else { Err("Windows menolak matriks warna layar".into()) }
                };
                let _ = reply.send(r);
            }
        });
        Mutex::new(tx)
    });
    let (rtx, rrx) = mpsc::channel();
    tx.lock().map_err(|e| e.to_string())?.send((s, rtx)).map_err(|e| e.to_string())?;
    rrx.recv().map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    #[test]
    fn saturation_keeps_gray_and_identity() {
        let m = super::saturation_matrix(1.0);
        for i in 0..5 { for j in 0..5 { assert_eq!(m[i * 5 + j], if i == j { 1.0 } else { 0.0 }); } }
        // s = 0: setiap warna jadi luma-nya; abu-abu (0.5,0.5,0.5) tetap 0.5 di semua s
        for s in [0.0f32, 0.5, 1.7] {
            let m = super::saturation_matrix(s);
            for j in 0..3 { let out: f32 = (0..3).map(|i| 0.5 * m[i * 5 + j]).sum(); assert!((out - 0.5).abs() < 1e-6); }
        }
    }

    // Menulis nilai yang sama dengan nilai sekarang (tidak ada perubahan di layar), untuk menguji jalur tulis.
    #[test]
    #[ignore]
    fn probe_write_noop() {
        println!("saturation(1.0) = {:?}", super::set_saturation(1.0));
        for m in crate::monitor::list() {
            if let Ok(v) = super::get_vibrance(&m.device) {
                println!("{} set_vibrance({}) = {:?}, after = {:?}", m.device, v.current, super::set_vibrance(&m.device, v.current), super::get_vibrance(&m.device).map(|x| x.current));
            }
        }
    }

    // Hanya membaca. Jalankan: cargo test -- --ignored --nocapture
    #[test]
    #[ignore]
    fn probe_vibrance() {
        for m in crate::monitor::list() { println!("{} vibrance = {:?}", m.device, super::get_vibrance(&m.device).map(|v| (v.current, v.min, v.max, v.default))); }
    }
}

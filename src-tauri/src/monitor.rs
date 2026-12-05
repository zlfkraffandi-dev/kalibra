//! Akses monitor di Windows:
//! - DDC/CI (dxva2) untuk membaca/menulis setelan fisik monitor (brightness, contrast, RGB gain, ...)
//! - Gamma ramp GPU (SetDeviceGammaRamp) untuk koreksi gamma & white balance lewat software.
//! Handle tidak disimpan: setiap panggilan membuka lalu menutup handle-nya sendiri.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitors, DisplayConfigGetDeviceInfo, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, GetVCPFeatureAndVCPFeatureReply, GetDisplayConfigBufferSizes,
    QueryDisplayConfig, SetVCPFeature, DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
    DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_PATH_INFO,
    DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, PHYSICAL_MONITOR,
    QDC_ONLY_ACTIVE_PATHS,
};
use windows::Win32::Foundation::{HANDLE, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    CreateDCW, DeleteDC, EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    MONITORINFOEXW,
};
use windows::Win32::UI::ColorSystem::SetDeviceGammaRamp;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Monitor {
    /// Identitas stabil untuk menyimpan setelan (device path monitor; cadangan: nama GDI).
    pub id: String,
    /// Nama GDI (mis. DISPLAY1), dipakai untuk semua perintah ke monitor ini.
    pub device: String,
    pub name: String,
    pub primary: bool,
    pub width: i32,
    pub height: i32,
    pub ddc: bool,
}

#[derive(Serialize)]
pub struct Vcp {
    pub current: u32,
    pub max: u32,
}

fn wstr(buf: &[u16]) -> String {
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..end])
}

fn hmonitors() -> Vec<HMONITOR> {
    unsafe extern "system" fn cb(h: HMONITOR, _: HDC, _: *mut RECT, l: LPARAM) -> BOOL {
        (*(l.0 as *mut Vec<HMONITOR>)).push(h);
        BOOL(1)
    }
    let mut v: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(cb), LPARAM(&mut v as *mut _ as isize));
    }
    v
}

/// Nama GDI ("\\.\DISPLAY1") -> (nama ramah mis. "DELL U2720Q", device path stabil) lewat DisplayConfig API.
fn friendly_names() -> HashMap<String, (String, String)> {
    let mut map = HashMap::new();
    unsafe {
        let (mut np, mut nm) = (0u32, 0u32);
        if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut np, &mut nm).is_err() {
            return map;
        }
        let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); np as usize];
        let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); nm as usize];
        if QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &mut np, paths.as_mut_ptr(), &mut nm, modes.as_mut_ptr(), None).is_err() {
            return map;
        }
        for p in &paths[..np as usize] {
            let mut src = DISPLAYCONFIG_SOURCE_DEVICE_NAME::default();
            src.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME;
            src.header.size = std::mem::size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32;
            src.header.adapterId = p.sourceInfo.adapterId;
            src.header.id = p.sourceInfo.id;
            let mut tgt = DISPLAYCONFIG_TARGET_DEVICE_NAME::default();
            tgt.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
            tgt.header.size = std::mem::size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32;
            tgt.header.adapterId = p.targetInfo.adapterId;
            tgt.header.id = p.targetInfo.id;
            if DisplayConfigGetDeviceInfo(&mut src.header) == 0 && DisplayConfigGetDeviceInfo(&mut tgt.header) == 0 {
                map.insert(wstr(&src.viewGdiDeviceName), (wstr(&tgt.monitorFriendlyDeviceName), wstr(&tgt.monitorDevicePath)));
            }
        }
    }
    map
}

fn monitor_info(h: HMONITOR) -> Option<MONITORINFOEXW> {
    let mut mi = MONITORINFOEXW::default();
    mi.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    unsafe { GetMonitorInfoW(h, &mut mi as *mut _ as *mut MONITORINFO).as_bool().then_some(mi) }
}

/// Cari monitor berdasarkan nama GDI-nya; urutan enumerasi tidak stabil saat monitor dicabut/dipasang.
fn find(device: &str) -> Result<(HMONITOR, MONITORINFOEXW), String> {
    hmonitors()
        .into_iter()
        .find_map(|h| monitor_info(h).filter(|mi| wstr(&mi.szDevice) == device).map(|mi| (h, mi)))
        .ok_or_else(|| "Monitor tidak ditemukan. Sambungan monitor berubah; pilih ulang monitornya.".into())
}

/// Buka handle fisik monitor, jalankan `f`, lalu tutup handle-nya.
fn with_physical<T>(hm: HMONITOR, f: impl FnOnce(HANDLE) -> Result<T, String>) -> Result<T, String> {
    unsafe {
        let mut n = 0u32;
        GetNumberOfPhysicalMonitorsFromHMONITOR(hm, &mut n).map_err(|e| e.message())?;
        if n == 0 {
            return Err("Monitor tidak mendukung DDC/CI".into());
        }
        let mut pms = vec![PHYSICAL_MONITOR::default(); n as usize];
        GetPhysicalMonitorsFromHMONITOR(hm, &mut pms).map_err(|e| e.message())?;
        let r = f(pms[0].hPhysicalMonitor);
        let _ = DestroyPhysicalMonitors(&pms);
        r
    }
}

fn read_vcp(h: HANDLE, code: u8) -> Option<Vcp> {
    // DDC/CI sering gagal sesekali; coba sampai 3 kali.
    for _ in 0..3 {
        let (mut cur, mut max) = (0u32, 0u32);
        if unsafe { GetVCPFeatureAndVCPFeatureReply(h, code, None, &mut cur, Some(&mut max)) } != 0 {
            return Some(Vcp { current: cur, max });
        }
        std::thread::sleep(std::time::Duration::from_millis(40));
    }
    None
}

pub fn list() -> Vec<Monitor> {
    let names = friendly_names();
    hmonitors()
        .into_iter()
        .enumerate()
        .filter_map(|(i, h)| {
            let mi = monitor_info(h)?;
            let device = wstr(&mi.szDevice);
            let r = mi.monitorInfo.rcMonitor;
            let ddc = with_physical(h, |ph| Ok(read_vcp(ph, 0x10).is_some())).unwrap_or(false);
            let (name, path) = names.get(&device).cloned().unwrap_or_default();
            Some(Monitor {
                id: if path.is_empty() { device.clone() } else { path },
                name: if name.is_empty() { format!("Monitor {}", i + 1) } else { name },
                device,
                primary: mi.monitorInfo.dwFlags & 1 != 0, // MONITORINFOF_PRIMARY
                width: r.right - r.left,
                height: r.bottom - r.top,
                ddc,
            })
        })
        .collect()
}

pub fn get_vcp(device: &str, code: u8) -> Result<Vcp, String> {
    with_physical(find(device)?.0, |h| read_vcp(h, code).ok_or_else(|| format!("VCP 0x{code:02X} tidak didukung")))
}

pub fn set_vcp(device: &str, code: u8, value: u32) -> Result<(), String> {
    with_physical(find(device)?.0, |h| {
        for _ in 0..3 {
            if unsafe { SetVCPFeature(h, code, value) } != 0 {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(40));
        }
        Err(format!("Gagal menulis VCP 0x{code:02X}"))
    })
}

/// Koreksi software yang dipasang ke gamma ramp GPU.
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
pub struct Ramp {
    /// Gamma asli monitor yang terukur; 2.2 = tanpa koreksi.
    pub gamma: f64,
    /// Selisih gamma per kanal R, G, B (0 = sama dengan `gamma`).
    pub channel_gamma: [f64; 3],
    /// Geser level, -0.15..0.15 (0 = tanpa perubahan).
    pub brightness: f64,
    /// Kontras di sekitar titik tengah (1 = tanpa perubahan).
    pub contrast: f64,
    /// Gain akhir per kanal, sudah termasuk suhu warna (1 = penuh).
    pub gains: [f64; 3],
}

#[cfg(test)]
impl Ramp {
    pub const IDENTITY: Ramp = Ramp { gamma: 2.2, channel_gamma: [0.0; 3], brightness: 0.0, contrast: 1.0, gains: [1.0; 3] };
}

/// Ramp 256 titik per kanal: v = x^(2.2/γc), lalu kontras, brightness, gain; dijepit 0..1.
pub fn build_ramp(r: &Ramp) -> [u16; 768] {
    let mut ramp = [0u16; 768];
    for c in 0..3 {
        let exp = 2.2 / (r.gamma + r.channel_gamma[c]).clamp(1.0, 4.0);
        let gain = r.gains[c].clamp(0.0, 1.0);
        for i in 0..256 {
            let v = (i as f64 / 255.0).powf(exp);
            let v = ((v - 0.5) * r.contrast.clamp(0.5, 1.5) + 0.5 + r.brightness.clamp(-0.5, 0.5)) * gain;
            ramp[c * 256 + i] = (v.clamp(0.0, 1.0) * 65535.0).round() as u16;
        }
    }
    ramp
}

pub fn set_ramp(device: &str, r: &Ramp) -> Result<(), String> {
    let (_, mi) = find(device)?;
    let ramp = build_ramp(r);
    unsafe {
        let hdc = CreateDCW(PCWSTR(mi.szDevice.as_ptr()), PCWSTR(mi.szDevice.as_ptr()), PCWSTR::null(), None);
        if hdc.is_invalid() {
            return Err("Tidak bisa membuka display".into());
        }
        let ok = SetDeviceGammaRamp(hdc, ramp.as_ptr() as *const _).as_bool();
        let _ = DeleteDC(hdc);
        if ok { Ok(()) } else { Err("Windows menolak gamma ramp ini (nilai terlalu ekstrem, atau HDR aktif)".into()) }
    }
}

#[cfg(test)]
mod tests {
    use super::{build_ramp, Ramp};

    // Hanya membaca, tidak mengubah setelan. Jalankan: cargo test -- --ignored --nocapture
    #[test]
    #[ignore]
    fn probe_hardware() {
        for m in super::list() {
            let b = super::get_vcp(&m.device, 0x10).map(|v| format!("{}/{}", v.current, v.max));
            println!("{} | {} | {} | {}x{} | primary={} ddc={} brightness={:?}", m.device, m.id, m.name, m.width, m.height, m.primary, m.ddc, b);
        }
    }
    #[test]
    fn ramp_identity_and_correction() {
        let id = Ramp::IDENTITY;
        let r = build_ramp(&id);
        assert_eq!((r[0], r[255], r[128]), (0, 65535, 128 * 257));
        // monitor 2.4 (terlalu gelap) -> nada tengah dinaikkan
        assert!(build_ramp(&Ramp { gamma: 2.4, ..id })[128] > r[128]);
        // gain merah 0.9 -> putih merah = 90%, kanal lain utuh
        let g = build_ramp(&Ramp { gains: [0.9, 1.0, 1.0], ..id });
        assert_eq!((g[255], g[511]), ((0.9f64 * 65535.0).round() as u16, 65535));
        // gamma biru +0.2 -> hanya nada tengah biru yang naik
        let b = build_ramp(&Ramp { channel_gamma: [0.0, 0.0, 0.2], ..id });
        assert!(b[512 + 128] > r[128] && b[128] == r[128]);
        // brightness +0.05 mengangkat hitam; kontras 0.9 menurunkan putih
        assert!(build_ramp(&Ramp { brightness: 0.05, ..id })[0] > 0);
        assert!(build_ramp(&Ramp { contrast: 0.9, ..id })[255] < 65535);
    }
}

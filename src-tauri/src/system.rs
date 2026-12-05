//! Integrasi sistem Windows:
//! - Single-instance (named mutex): membuka ulang jendela yang sedang sembunyi di system tray.
//! - Auto-start saat login Windows lewat HKCU\Software\Microsoft\Windows\CurrentVersion\Run.

use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS, ERROR_FILE_NOT_FOUND};
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, REG_SZ, REG_VALUE_TYPE,
};
use windows::Win32::System::Threading::CreateMutexW;
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
};

const RUN_KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const RUN_VALUE: PCWSTR = w!("Kalibra");
const MUTEX_NAME: PCWSTR = w!("Local\\id.kalibra.app.single-instance");

/// Pastikan hanya ada satu proses Kalibra.
/// Kalau sudah berjalan (termasuk saat sembunyi di tray), tampilkan jendela yang lama lalu kembalikan `false`.
pub fn ensure_single_instance(start_hidden: bool) -> bool {
    unsafe {
        let Ok(handle) = CreateMutexW(None, false, MUTEX_NAME) else {
            return true;
        };
        if GetLastError() == ERROR_ALREADY_EXISTS {
            if !start_hidden {
                if let Ok(hwnd) = FindWindowW(None, w!("Kalibra")) {
                    if !hwnd.is_invalid() {
                        let _ = ShowWindow(hwnd, SW_SHOW);
                        let _ = ShowWindow(hwnd, SW_RESTORE);
                        let _ = SetForegroundWindow(hwnd);
                    }
                }
            }
            return false;
        }
        // HANDLE tidak ditutup agar mutex tetap hidup sampai proses selesai.
        let _ = handle;
        true
    }
}

fn wide_null(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

pub fn autostart_command() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| format!("Gagal membaca lokasi aplikasi: {e}"))?;
    Ok(format!("\"{}\" --background", exe.display()))
}

pub fn get_autostart() -> bool {
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY, None, KEY_READ, &mut hkey).is_err() {
            return false;
        }
        let mut typ = REG_VALUE_TYPE::default();
        let mut len = 0u32;
        let ok = RegQueryValueExW(hkey, RUN_VALUE, None, Some(&mut typ), None, Some(&mut len)).is_ok()
            && typ == REG_SZ
            && len > 2;
        let _ = RegCloseKey(hkey);
        ok
    }
}

pub fn set_autostart(enabled: bool) -> Result<bool, String> {
    unsafe {
        let mut hkey = HKEY::default();
        RegOpenKeyExW(HKEY_CURRENT_USER, RUN_KEY, None, KEY_SET_VALUE, &mut hkey)
            .ok()
            .map_err(|e| format!("Gagal membuka pengaturan startup Windows: {e}"))?;
        let res = if enabled {
            match autostart_command() {
                Ok(cmd) => {
                    let wide = wide_null(&cmd);
                    let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
                    RegSetValueExW(hkey, RUN_VALUE, None, REG_SZ, Some(bytes))
                        .ok()
                        .map(|_| true)
                        .map_err(|e| format!("Gagal menyimpan startup Windows: {e}"))
                }
                Err(e) => Err(e),
            }
        } else {
            let err = RegDeleteValueW(hkey, RUN_VALUE);
            if err.is_ok() || err == ERROR_FILE_NOT_FOUND {
                Ok(false)
            } else {
                Err(format!("Gagal menghapus startup Windows: {}", err.to_hresult()))
            }
        };
        let _ = RegCloseKey(hkey);
        res
    }
}

/// Kalau auto-start sudah aktif, perbarui path ke exe yang sedang berjalan (mis. setelah pindah ke versi installer).
pub fn refresh_autostart_if_enabled() {
    if get_autostart() {
        let _ = set_autostart(true);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn autostart_command_quotes_exe_with_background_flag() {
        let cmd = super::autostart_command().unwrap();
        assert!(cmd.starts_with('"'));
        assert!(cmd.ends_with("\" --background"));
    }
}

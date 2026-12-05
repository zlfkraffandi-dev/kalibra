#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod color;
mod monitor;
mod system;

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

struct AppState {
    close_to_tray: AtomicBool,
    tray_autostart: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppPrefs {
    close_to_tray: bool,
    autostart: bool,
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

// (async) = jalan di thread pool, supaya DDC/CI yang lambat tidak membekukan jendela.
#[tauri::command(async)]
fn list_monitors() -> Vec<monitor::Monitor> {
    monitor::list()
}

#[tauri::command(async)]
fn get_vcp(device: String, code: u8) -> Result<monitor::Vcp, String> {
    monitor::get_vcp(&device, code)
}

#[tauri::command(async)]
fn set_vcp(device: String, code: u8, value: u32) -> Result<(), String> {
    monitor::set_vcp(&device, code, value)
}

#[tauri::command(async)]
fn set_ramp(device: String, ramp: monitor::Ramp) -> Result<(), String> {
    monitor::set_ramp(&device, &ramp)
}

#[tauri::command(async)]
fn get_vibrance(device: String) -> Result<color::Vibrance, String> {
    color::get_vibrance(&device)
}

#[tauri::command(async)]
fn set_vibrance(device: String, level: i32) -> Result<(), String> {
    color::set_vibrance(&device, level)
}

#[tauri::command(async)]
fn set_saturation(value: f32) -> Result<(), String> {
    color::set_saturation(value)
}

#[tauri::command]
fn get_app_prefs(state: tauri::State<'_, AppState>) -> AppPrefs {
    AppPrefs {
        close_to_tray: state.close_to_tray.load(Ordering::Relaxed),
        autostart: system::get_autostart(),
    }
}

#[tauri::command]
fn set_close_to_tray(state: tauri::State<'_, AppState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
fn set_autostart(state: tauri::State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    let val = system::set_autostart(enabled)?;
    if let Ok(guard) = state.tray_autostart.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_checked(val);
        }
    }
    Ok(val)
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/// Simpan gambar uji ke folder Downloads supaya bisa dikirim ke HP / device lain.
#[tauri::command(async)]
fn save_file(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> Result<String, String> {
    // Hanya nama PNG sederhana; tidak pernah menimpa file yang sudah ada.
    let stem = name.strip_suffix(".png").filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
        .ok_or("Nama file tidak valid")?;
    let dir = app.path().download_dir().map_err(|e| e.to_string())?; // folder Downloads asli, juga kalau dipindah
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut path = dir.join(format!("{stem}.png"));
    for i in 2.. {
        if !path.exists() { break; }
        path = dir.join(format!("{stem}-{i}.png"));
    }
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

fn main() {
    let start_hidden = std::env::args().any(|a| a == "--background");
    if !system::ensure_single_instance(start_hidden) {
        return;
    }

    tauri::Builder::default()
        .manage(AppState {
            close_to_tray: AtomicBool::new(true),
            tray_autostart: Mutex::new(None),
        })
        .setup(move |app| {
            system::refresh_autostart_if_enabled();

            let open_item = MenuItem::with_id(app, "open", "Buka Kalibra", true, None::<&str>)?;
            let reapply_item = MenuItem::with_id(app, "reapply", "Pasang ulang warna", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let autostart_item = CheckMenuItem::with_id(
                app,
                "autostart",
                "Mulai otomatis saat Windows menyala",
                true,
                system::get_autostart(),
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Keluar", true, None::<&str>)?;

            if let Ok(mut guard) = app.state::<AppState>().tray_autostart.lock() {
                *guard = Some(autostart_item.clone());
            }

            let menu = Menu::with_items(app, &[&open_item, &reapply_item, &sep1, &autostart_item, &sep2, &quit_item])?;

            let mut tray = TrayIconBuilder::with_id("main-tray")
                .tooltip("Kalibra — Kalibrasi monitor")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_main(app),
                    "reapply" => {
                        let _ = app.emit("kalibra:reapply", ());
                    }
                    "autostart" => {
                        let next = !system::get_autostart();
                        let res = system::set_autostart(next).unwrap_or_else(|_| system::get_autostart());
                        if let Ok(guard) = app.state::<AppState>().tray_autostart.lock() {
                            if let Some(item) = guard.as_ref() {
                                let _ = item.set_checked(res);
                            }
                        }
                        let _ = app.emit("kalibra:autostart-changed", res);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            tray.build(app)?;

            if !start_hidden {
                show_main(app.handle());
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let keep_in_tray = window
                    .app_handle()
                    .state::<AppState>()
                    .close_to_tray
                    .load(Ordering::Relaxed);
                if keep_in_tray {
                    api.prevent_close();
                    if window.is_fullscreen().unwrap_or(false) {
                        let _ = window.set_fullscreen(false);
                    }
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_monitors,
            get_vcp,
            set_vcp,
            set_ramp,
            save_file,
            get_vibrance,
            set_vibrance,
            set_saturation,
            get_app_prefs,
            set_close_to_tray,
            set_autostart,
            quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Kalibra");
}

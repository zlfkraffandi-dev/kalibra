# Kalibra

Aplikasi desktop Windows yang ringan untuk kalibrasi monitor secara visual — menggabungkan pola uji kalibrasi, kontrol hardware monitor (**DDC/CI**), koreksi warna **GPU Gamma Ramp**, **NVIDIA Digital Vibrance**, dan **Saturasi layar penuh Windows** dalam satu jendela bebas bias warna (antarmuka abu-abu netral `R=G=B`).

> Butuh panduan lengkap cara kalibrasi monitor atau menyamakan warna monitor dengan layar HP? Baca **[TUTORIAL.md](./TUTORIAL.md)**.

---

## Fitur Utama

- **Panduan Kalibrasi 8 Pola Uji**
  Level hitam, level putih, gamma 2.2, white balance (netral), gradasi 32 tingkat, warna & saturasi, ketajaman piksel 1:1, serta uji piksel mati & keseragaman layar.
- **Kontrol Hardware Monitor (DDC/CI)**
  Ubah Brightness, Contrast, Gain RGB, Black Level RGB, Saturasi monitor, Hue, dan Sharpness langsung dari slider di aplikasi tanpa menekan tombol OSD fisik monitor (mendukung multi-monitor).
- **Koreksi Software (GPU Gamma Ramp)**
  Atur Gamma global, Gamma per kanal (R/G/B), Brightness & Contrast GPU, Suhu warna (`4500 K – 8000 K`), serta Gain RGB GPU melalui Windows `SetDeviceGammaRamp`.
- **Saturasi & Vibrance**
  - **Vibrance (NVIDIA NVAPI):** kontrol *Digital Vibrance* per monitor (0–100%, bawaan 50%).
  - **Saturasi layar (Windows Magnification API):** matriks warna layar penuh Rec.709 (0% hitam-putih sampai 200%, bawaan 100%).
- **Mode Pengaturan Lengkap & Foto Pembanding**
  Drag-and-drop foto referensi sendiri, perbandingan berdampingan (A/B), tampilan `Pas` / `1:1` / `Penuh`, pilihan latar Hitam / Abu / Putih, serta tombol ekspor `kalibra-gambar-uji.png` untuk dibuka di HP/perangkat lain.
- **Preset Multi-Kondisi**
  Simpan kombinasi setelan (mis. *Siang*, *Malam*, *Editing*) mencakup GPU ramp, saturasi, vibrance, dan nilai DDC/CI.
- **System Tray, Auto-Start & Pemasangan Ulang Otomatis**
  - Menutup jendela (`×`) menyembunyikan Kalibra ke system tray sehingga saturasi layar dan profil warna tetap aktif.
  - Mendukung **Mulai otomatis saat Windows menyala** (`--background`) langsung di tray tanpa memunculkan jendela.
  - Otomatis memasang ulang koreksi warna setelah bangun dari *Sleep* atau saat monitor tersambung kembali.
  - Single-instance: membuka ulang aplikasi saat aktif di tray langsung menampilkan jendela yang ada.

---

## Instalasi Cepat (Windows 10/11 64-bit)

1. Buka halaman **[Releases](https://github.com/zlfkraffandi-dev/kalibra/releases)** dan unduh **`Kalibra_1.0.0_x64-setup.exe`**.
2. Jalankan installer dan ikuti langkah pemasangan sampai selesai.
3. Buka **Kalibra** dari Start Menu atau Desktop.

---

## Pintasan Keyboard

| Tombol | Fungsi |
|---|---|
| `F` | Masuk / keluar layar penuh pada pola uji atau foto |
| `Esc` | Keluar dari layar penuh |
| `H` | Sembunyikan / tampilkan panel kontrol saat layar penuh |
| `PageDown` / `PageUp` | Pindah ke langkah panduan berikutnya / sebelumnya |
| `←` / `→` | Ganti foto pembanding (saat di mode Pengaturan → Foto) |
| `Spasi` | Ganti warna layar penuh (pada langkah Piksel mati) |
| **Klik ganda slider** | Kembalikan slider tersebut ke nilai bawaan |

---

## Build dari Source

### Prasyarat
- **Windows 10 / 11 (x64)** dengan Microsoft Edge WebView2 Runtime (sudah terpasang bawaan di Windows 11 & Windows 10 terbaru)
- **Node.js** 18+
- **Rust** (stable toolchain) + Visual Studio C++ Build Tools

### Menjalankan & Membangun

```bash
# 1. Clone repositori
git clone https://github.com/zlfkraffandi-dev/kalibra.git
cd kalibra

# 2. Pasang dependensi CLI Tauri
npm install

# 3. Jalankan mode pengembangan
npm run dev

# 4. Jalankan unit test Rust
cd src-tauri && cargo test && cd ..

# 5. Bangun release & installer NSIS (.exe)
npm run build
```

Hasil build akan berada di:
- Executable: `src-tauri/target/release/kalibra.exe`
- Installer NSIS: `src-tauri/target/release/bundle/nsis/Kalibra_1.0.0_x64-setup.exe`

---

## Struktur Proyek

```text
kalibra/
├── src/                        # Frontend murni (tanpa framework, netral R=G=B)
│   ├── index.html              # Struktur aplikasi & custom titlebar
│   ├── styles.css              # Desain abu-abu netral & layout responsif
│   ├── patterns.js             # Generator kanvas 8 pola uji & gambar referensi
│   ├── app.js                  # Logika UI, preset, foto pembanding & sinkronisasi tray
│   ├── mark.svg                # Ikon aplikasi
│   └── fonts/                  # Font lokal Host Grotesk & JetBrains Mono
├── src-tauri/                  # Backend Rust (Tauri v2)
│   ├── src/
│   │   ├── main.rs             # Perintah Tauri, system tray & lifecycle jendela
│   │   ├── monitor.rs          # Enumerasi monitor, DDC/CI (dxva2) & GPU gamma ramp
│   │   ├── color.rs            # NVIDIA Digital Vibrance (NVAPI) & saturasi layar (Magnification API)
│   │   └── system.rs           # Single-instance mutex & Windows Registry auto-start
│   ├── capabilities/           # Izin jendela Tauri v2
│   ├── Cargo.toml
│   └── tauri.conf.json
├── README.md
└── TUTORIAL.md                 # Panduan kalibrasi langkah demi langkah
```

---

## Catatan Akurasi

Kalibrasi visual sangat membantu menyelaraskan kontras, gamma, titik putih, dan saturasi untuk penggunaan harian maupun menyamakan tampilan antar-layar. Untuk kebutuhan cetak profesional atau color grading yang menuntut ΔE < 1, gunakan hardware colorimeter.

## Lisensi

ISC

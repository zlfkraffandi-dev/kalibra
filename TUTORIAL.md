# Tutorial Penggunaan Kalibra

Panduan ini membahas cara menginstal Kalibra, melakukan kalibrasi monitor langkah demi langkah, menyamakan warna monitor dengan layar HP/perangkat referensi, mengelola preset, hingga mengatur agar profil warna selalu aktif otomatis setiap PC menyala.

---

## Daftar Isi

1. [Instalasi & Persiapan Awal](#1-instalasi--persiapan-awal)
2. [Kalibrasi Lewat Panduan (8 Langkah)](#2-kalibrasi-lewat-panduan-8-langkah)
3. [Menyamakan Monitor dengan HP / Layar Referensi](#3-menyamakan-monitor-dengan-hp--layar-referensi)
4. [Menyimpan & Menggunakan Preset](#4-menyimpan--menggunakan-preset)
5. [System Tray, Auto-Start & Persistensi Warna](#5-system-tray-auto-start--persistensi-warna)
6. [Troubleshooting](#6-troubleshooting)

---

## 1. Instalasi & Persiapan Awal

### Instalasi
1. Unduh **`Kalibra_1.0.0_x64-setup.exe`** dari halaman [Releases](https://github.com/zlfkraffandi-dev/kalibra/releases).
2. Jalankan installer hingga selesai, lalu buka **Kalibra**.
3. Jika kamu memiliki lebih dari satu monitor, pilih monitor target lewat dropdown di bagian tengah atas, lalu pastikan jendela Kalibra berada di monitor yang sedang dikalibrasi.

### Persiapan Wajib Sebelum Mulai
Agar hasil kalibrasi akurat dan tidak berubah-ubah:
- **Nyalakan monitor minimal 30 menit** agar suhu backlight stabil.
- **Gunakan mode gambar `Standard` atau `Custom`** di menu OSD monitor (hindari mode *Vivid*, *Cinema*, *Game*, atau *sRGB locked* yang mengunci slider).
- **Matikan sementara** Windows **Night Light**, **HDR**, dan fitur **Dynamic Contrast / DCR** di monitor.
- **Aktifkan DDC/CI** di menu OSD monitor jika ingin mengatur brightness, contrast, dan RGB gain langsung dari slider Kalibra. Titik berwarna emas pada indikator **DDC/CI aktif** menandakan monitor mendukung kontrol langsung.
- **Atur lampu ruangan** sesuai kondisi kamu biasa bekerja.

---

## 2. Kalibrasi Lewat Panduan (8 Langkah)

Klik **Mulai panduan** di halaman awal. Gunakan tombol `F` kapan saja untuk masuk **layar penuh** (dan tekan `H` untuk menyembunyikan panel sementara).

### Langkah 1 — Level Hitam (`Brightness`)
- Geser slider **Brightness** monitor hingga latar belakang terlihat **hitam pekat**, namun kotak angka **3 ke atas masih terlihat jelas** (kotak 1 dan 2 boleh samar/nyaris menyatu).
- *Terlalu tinggi:* latar hitam terlihat abu-abu pudar.
- *Terlalu rendah:* banyak kotak gelap menghilang (detail bayangan jadi crushed).

### Langkah 2 — Level Putih (`Contrast`)
- Naikkan **Contrast** monitor setinggi mungkin selama kotak terang sampai **252 atau lebih** masih bisa dibedakan dari latar putih.
- Jika kotak terang mulai menyatu dengan putih polos, turunkan sedikit contrast.
- **Tips:** Brightness dan contrast saling memengaruhi — cek ulang **Level hitam** sebentar setelah mengatur contrast.

### Langkah 3 — Gamma (`Gamma monitor`)
- Mundur sedikit dari monitor atau sipitkan mata.
- Geser slider **Gamma monitor** sampai kotak bertanda **γ 2.2** paling menyatu dengan latar garis-garis di keempat baris (putih, merah, hijau, biru).
- Nilai `2.20` berarti tanpa koreksi software. Jika monitor punya menu *Gamma* fisik di OSD, coba pilih opsi yang paling mendekati 2.2 dulu sebelum koreksi halus lewat software.

### Langkah 4 — White Balance (`Gain RGB`)
- Perhatikan kolom abu-abu dari gelap hingga terang: semuanya harus terlihat **netral tanpa rona** kebiruan, kemerahan, atau kehijauan.
- **Utamakan slider Monitor (DDC/CI)** (`Gain merah`, `Gain hijau`, `Gain biru`) terlebih dahulu: turunkan sedikit kanal warna yang terasa berlebih.
- Gunakan **Koreksi software (GPU)** hanya untuk penyesuaian halus atau jika monitor tidak mendukung kontrol gain RGB lewat DDC/CI.

### Langkah 5 — Gradasi
- Periksa apakah gradasi dari hitam ke penuh terlihat mulus tanpa patah warna (*banding*), dan 32 kotak abu-abu di baris bawah terpisah semua.
- Jika terlihat garis patah/banding parah, koreksi gamma GPU mungkin terlalu ekstrem — kurangi sedikit nilainya.

### Langkah 6 — Warna & Saturasi
- Pastikan warna terlihat hidup namun tidak seperti neon, kuning bersih (tidak kehijauan/oranye), dan ketiga tingkat kecerahan (termasuk 25%) masih terlihat berbeda.
- Di langkah ini tersedia:
  - **Saturasi monitor** (DDC/CI, jika didukung monitor).
  - **Vibrance** (NVIDIA Digital Vibrance, per monitor).
  - **Saturasi layar** (matriks warna layar penuh Windows).

### Langkah 7 — Ketajaman (`Sharpness`)
- Garis 1 piksel harus tegas tanpa garis terang/halo di sekitar teks 9 px.
- Jika tampak halo terang di tepi huruf, turunkan **Sharpness**. Jika tampak buram, pastikan skala/resolusi Windows memakai resolusi native monitor.

### Langkah 8 — Piksel Mati & Keseragaman
- Masuk layar penuh (`F`) dan klik layar atau tekan **Spasi** untuk berganti warna (Putih, Hitam, Merah, Hijau, Biru, Abu 50%).
- Periksa apakah ada titik mati/terang (*dead/stuck pixel*), *backlight bleed* di tepi saat layar hitam, atau area warna tidak rata di layar putih/abu-abu.

---

## 3. Menyamakan Monitor dengan HP / Layar Referensi

Jika kamu ingin tampilan warna monitor mendekati layar HP (misalnya iPhone / AMOLED yang sudah jadi acuan matamu):

1. Buka menu **Pengaturan** di sidebar kiri atas.
2. Pada bagian **Foto pembanding**:
   - Klik **Simpan gambar uji untuk device lain** — Kalibra akan menyimpan `kalibra-gambar-uji.png` ke folder **Downloads**.
   - Atau tarik (*drag & drop*) foto favoritmu sendiri (potret warna kulit, pemandangan, grafis) langsung ke jendela Kalibra.
3. Kirim gambar yang sama ke HP, buka di HP dengan kecerahan nyaman (matikan *True Tone / Eye Comfort / Night Shift* di HP), lalu letakkan di samping monitor.
4. Sesuaikan slider di panel kanan dengan urutan yang paling bersih hasilnya:
   1. **Monitor (DDC/CI):** samakan dulu **Brightness** & **Contrast** agar terangnya mirip.
   2. **Nada (GPU):** atur **Gamma monitor** jika midtone (bagian tengah/bayangan) monitor terasa lebih pucat atau lebih gelap dibanding HP.
   3. **Warna (GPU):** geser **Suhu warna** (lebih rendah = lebih hangat/kekuningan, lebih tinggi = lebih dingin/kebiruan), lalu haluskan pakai **Gain merah / hijau / biru** jika masih ada rona tipis.
   4. **Saturasi & vibrance:**
      - Jika memakai GPU NVIDIA, mulai dari **Vibrance** (biasanya cukup naik ke **55%–65%**; bawaan 50%).
      - Gunakan **Saturasi layar** hanya untuk penyesuaian halus.
5. Klik ganda pada slider mana saja kapan pun ingin mengembalikannya ke nilai bawaan.

---

## 4. Menyimpan & Menggunakan Preset

Di bagian bawah **Pengaturan**, terdapat grup **Preset**:

1. Setelah warna dirasa pas, ketik nama preset (contoh: `Siang`, `Malam`, `Editing`, atau `Samakan HP`), lalu klik **Simpan** (atau tekan `Enter`).
2. Preset menyimpan seluruh konfigurasi aktif saat itu:
   - Koreksi GPU (gamma, brightness/contrast GPU, suhu warna, gain & gamma per kanal)
   - Saturasi layar Windows
   - Vibrance NVIDIA (untuk monitor tersebut)
   - Nilai DDC/CI monitor yang terbaca/diubah (untuk monitor tersebut)
3. Untuk berpindah preset kapan saja, cukup klik **Pakai** di samping nama preset.

---

## 5. System Tray, Auto-Start & Persistensi Warna

Kalibra dirancang agar kamu cukup mengatur sekali lalu tidak perlu memikirkannya lagi:

### Cara Kerja Tiap Jenis Setelan

| Jenis Setelan | Disimpan di | Saat Jendela Ditutup (`×`) | Saat PC Baru Dinyalakan (Auto-Start ON) |
|---|---|---|---|
| **Setelan Monitor (DDC/CI)** | Memori fisik monitor | Tetap aktif | Langsung aktif |
| **Koreksi GPU (Gamma / Warna)** | Profil Kalibra | Tetap aktif | Otomatis dipasang di latar belakang |
| **Vibrance (NVIDIA)** | Driver NVIDIA + profil Kalibra | Tetap aktif | Otomatis dipasang di latar belakang |
| **Saturasi layar (Windows)** | Aktif selama proses Kalibra berjalan | **Tetap aktif** (selama opsi tray nyala) | Otomatis dipasang di latar belakang |

### Opsi di **Pengaturan → Aplikasi**
- **Tetap jalan di system tray saat ditutup** *(aktif secara bawaan)*:
  Menekan tombol `×` akan menyembunyikan jendela ke ikon kecil di taskbar/system tray agar **Saturasi layar** tidak hilang dan pemantau sleep tetap berjalan.
- **Mulai otomatis saat Windows menyala** *(aktif secara bawaan)*:
  Kalibra otomatis berjalan diam-diam (`--background`) di tray saat kamu login ke Windows, langsung memasang ulang koreksi gamma GPU, vibrance, dan saturasi layar terakhir tanpa memunculkan jendela.

### Menu Klik Kanan Ikon System Tray
- **Klik kiri ikon Kalibra:** membuka kembali jendela utama.
- **Klik kanan ikon Kalibra:**
  - **Buka Kalibra** — tampilkan jendela.
  - **Pasang ulang warna** — sangat berguna jika ada game fullscreen atau aplikasi lain yang mereset gamma ramp Windows.
  - **Mulai otomatis saat Windows menyala** — aktifkan/matikan startup Windows langsung dari tray.
  - **Keluar** — menutup aplikasi sepenuhnya *(catatan: Saturasi layar Windows akan kembali ke 100% sampai Kalibra dibuka kembali)*.

---

## 6. Troubleshooting

### Monitor menampilkan "DDC/CI tidak tersedia"
- Cek menu tombol fisik (OSD) monitor dan cari opsi **DDC/CI**, lalu ubah ke **On**.
- Beberapa kabel/adaptor (terutama USB-C/HDMI hub murah atau KVM tertentu) memblokir sinyal DDC/CI. Coba colokkan langsung ke port GPU.
- Meski tanpa DDC/CI, kamu tetap bisa mengatur monitor lewat tombol fisiknya dan tetap memakai semua slider **GPU**, **Vibrance**, dan **Saturasi layar** di Kalibra.

### Muncul pesan "Windows menolak gamma ramp ini"
- Pastikan **Windows HDR** dalam keadaan mati (*Settings → System → Display → Use HDR: Off*). Windows tidak mengizinkan `SetDeviceGammaRamp` saat HDR aktif.
- Jika HDR sudah mati, artinya kombinasi gamma/brightness/contrast terlalu ekstrem bagi validasi keamanan Windows — kurangi sedikit nilai slidernya.

### Slider "Vibrance" tidak tersedia
- Fitur **Vibrance** menggunakan **NVIDIA NVAPI** sehingga hanya tersedia untuk monitor yang terhubung langsung ke GPU NVIDIA.
- Untuk GPU AMD/Intel, gunakan slider **Saturasi layar** atau **Saturasi monitor (DDC/CI)**.

### Warna kembali normal setelah bermain game fullscreen atau Sleep
- Setelah *Sleep*, Kalibra otomatis memasang ulang warna beberapa detik setelah PC bangun.
- Jika sebuah game exclusive-fullscreen mereset gamma ramp setelah ditutup, klik kanan ikon Kalibra di system tray → pilih **Pasang ulang warna**.

### Memindahkan / Memasang Ulang dari Installer
- Jika kamu sebelumnya menjalankan `kalibra.exe` dari folder lain lalu memasang lewat installer `Kalibra_1.0.0_x64-setup.exe`, cukup buka Kalibra hasil instalasi sekali — Kalibra otomatis memperbarui path startup Windows ke lokasi instalasi terbaru.

# My Absensi — Aplikasi Web Absensi QR Dinamis (Next.js + Neon PostgreSQL)

Aplikasi web absensi mobile-friendly dengan sistem **Single-Use Dynamic QR (1 QR = 1 Murid)**: setiap kali 1 murid memindai kode QR, token lama langsung hangus di database **Neon** dan layar Guru otomatis berganti ke kode QR baru (juga berotasi otomatis tiap 60 detik).

## Fitur Utama
- **Login 3 Peran (`Admin`, `Guru`, `Murid`)** dengan `username` & `password`.
- **Dashboard Modern Mobile-Friendly & Responsif PC:** Header biru gradasi, kartu status Navy dengan ring persentase kehadiran, Menu Utama grid 4 kolom, daftar kelas geser horizontal, aktivitas harian, dan navigasi bawah dengan tombol tengah QR menonjol.
- **Halaman Absen Guru (`/qr-session`):** Pilih Kelas & Mata Pelajaran + batas waktu terlambat, tampilkan QR dinamis (mendukung **Mode Proyektor Fullscreen**), lihat daftar murid yang baru scan secara *real-time*, dan kelola status Hadir/Izin/Sakit/Alpha.
- **Halaman Absen Murid (`/scan`):** Kamera pemindai QR langsung (plus input kode token cadangan).
- **Panel Admin (`/admin`):** Kelola akun Guru/Murid, **Import CSV massal**, kelola Kelas, Mata Pelajaran, & Jadwal Guru.
- **Rekap & Export CSV (`/rekap`):** Filter & pencarian backend + unduh laporan CSV.
- **Data Pribadi (`/profile`):** Edit informasi profil dan ganti password.

---

## Panduan Upload Manual ke Neon, GitHub, dan Vercel

### Langkah 1 — Siapkan Database di Neon
1. Buka [console.neon.tech](https://console.neon.tech) lalu buat project baru (misal: `my-absensi`).
2. Masuk ke menu **SQL Editor** di Neon, lalu copy-paste seluruh isi file `database/schema.sql` dan klik **Run** (Catatan: aplikasi juga otomatis membuat tabel jika belum ada saat pertama kali diakses).
3. Salin **Connection String** dari dashboard Neon (pastikan berakhiran `?sslmode=require`).

### Langkah 2 — Upload Manual ke GitHub
1. Buat repository baru di GitHub (misal: `my-absensi`).
2. Upload seluruh file proyek ini (jangan upload folder `node_modules` atau `.next` — sudah diatur di `.gitignore`), atau lewat terminal:
   ```bash
   git init
   git add .
   git commit -m "Initial My Absensi app"
   git branch -M main
   git remote add origin https://github.com/USERNAME/my-absensi.git
   git push -u origin main
   ```

### Langkah 3 — Deploy ke Vercel (Agar Kamera & HTTPS Aktif di HP)
1. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repository GitHub `my-absensi`.
2. Di bagian **Environment Variables**, tambahkan:
   - `DATABASE_URL` = *(paste Connection String dari Neon)*
   - `AUTH_SECRET` = *(isi kalimat acak panjang minimal 32 karakter)*
3. Klik **Deploy**.

### Akun Login Awal (Otomatis dibuat saat database masih kosong)
- **Admin:** `admin` / `admin123`
- **Guru:** `guru1` / `guru123`
- **Murid:** `rizki` / `murid123` (atau `siti`, `budi`, `ayu` dengan password `murid123`)

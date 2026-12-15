# Product Requirements Document (PRD): My Absensi

---
## ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)

### 1. Nama Projek & Problem Statement
- **Nama Aplikasi:** **My Absensi**
- **Masalah yang Diselesaikan:**
  Pada absensi QR konvensional yang memakai 1 kode QR statis untuk satu kelas, murid sering memotret dan membagikan kode QR ke grup chat agar teman yang tidak hadir bisa "titip absen".
- **Solusi Utama:**
  **My Absensi** menerapkan sistem **Single-Use Dynamic QR (1 QR = 1 Murid)**:
  1. Guru membuka sesi absensi untuk Kelas & Mata Pelajaran tertentu, lalu menampilkan QR besar di layar (HP/Laptop/Proyektor).
  2. Setiap kali **1 murid** berhasil memindai QR tersebut, kode QR lama **langsung hangus secara atomik di database** dan **otomatis berganti menjadi kode QR baru** untuk murid berikutnya.
  3. Untuk mencegah penyalahgunaan foto QR saat belum ada yang scan, kode QR juga **berotasi otomatis setiap 60 detik**.
  4. Nama murid yang baru berhasil scan langsung muncul di layar Guru secara *real-time*.

---

### 2. Peran Pengguna (3 Peran)
Seluruh pengguna login menggunakan **Username** dan **Password** pada satu halaman Login terpadu, lalu sistem mengarahkan ke antarmuka sesuai perannya:

1. **Admin**
   - Mengelola data master **Pengguna** (Admin, Guru, Murid): tambah, edit, hapus, reset password, serta **Import massal via CSV/Excel**.
   - Mengelola data **Kelas**, **Mata Pelajaran**, dan **Penugasan Guru–Kelas–Mapel**.
   - Memantau **Rekap Absensi** seluruh kelas dan mengunduh laporan (CSV).
   - Mengelola **Data Pribadi** (profil & ganti password).

2. **Guru**
   - Membuka **Sesi Absensi** dengan memilih **Kelas** & **Mata Pelajaran**, menentukan **batas waktu Terlambat** (menit dari sesi dibuka atau jam patokan).
   - Mengakses **Halaman Tampil QR (Khusus Guru)** — hanya Guru & Admin yang bisa membuka halaman penampil QR; mendukung **Mode Proyektor** (QR ekstra besar + countdown 60 detik + daftar murid yang baru scan muncul otomatis).
   - Memantau rekap kehadiran per kelas/pertemuan dan menandai status **Izin / Sakit / Alpha** jika diperlukan.
   - Mengelola **Data Pribadi** (profil & ganti password).

3. **Murid**
   - Melihat ringkasan persentase kehadirannya pada **Dashboard**.
   - Mengakses **Halaman Scan QR (Khusus Murid)** — menggunakan kamera HP secara langsung (dengan opsi fallback input kode token darurat jika kamera bermasalah). Tidak memiliki akses ke halaman generator QR Guru.
   - Melihat daftar **Kelas/Mapel**, **Riwayat Aktivitas Harian**, dan **Rekap Kehadiran Pribadi**.
   - Mengelola **Data Pribadi** (edit info kontak/foto avatar & ganti password).

---

### 3. Arsitektur & Lingkungan Kerja (Siap Upload Manual ke GitHub + Vercel + Neon)
- **Framework Fullstack (Modular):** **Next.js (App Router)** + **TypeScript** + **Tailwind CSS**.
  * *Alasan Modular:* Cocok untuk aplikasi multi-role (Admin, Guru, Murid) dengan API Routes backend terintegrasi dalam 1 repositori GitHub, sehingga tinggal hubungkan ke Vercel dan database Neon tanpa setup server terpisah.
- **Database Cloud:** **Neon (Serverless PostgreSQL)** menggunakan driver `@neondatabase/serverless` / `pg` melalui environment variable `DATABASE_URL`.
- **Keamanan Autentikasi:**
  * Password di-hash menggunakan `crypto.scryptSync` (bawaan Node.js dengan salt acak per user) — ringan, aman, dan bebas kendala dependensi native saat deploy ke Vercel.
  * Sesi login memakai signed HTTP-only cookie (HMAC-SHA256) menggunakan secret dari environment variable `AUTH_SECRET`.
- **Kamera QR Scanner & Generator:**
  * **Generator QR (Guru):** `qrcode` (render SVG/Canvas tajam di layar HP maupun Proyektor).
  * **Scanner QR (Murid):** `html5-qrcode` (akses kamera belakang HP secara langsung via HTTPS di Vercel/localhost).
- **Kemudahan Upload Manual ke Neon & GitHub:**
  * Tersedia file `database/schema.sql` lengkap (bisa langsung di-copy-paste ke **Neon SQL Editor**).
  * Tersedia mekanisme **Auto-Initialize & Safe Seed** idempoten (`CREATE TABLE IF NOT EXISTS`) yang otomatis memastikan tabel siap dan membuat akun demo awal (Admin, Guru, Murid) jika database masih kosong.

---

### 4. Alur Kerja Aplikasi (User Flow)
1. **Login:** Pengguna memasukkan `username` dan `password`. Sistem memvalidasi ke tabel `users`, membuat cookie sesi, dan mengarahkan ke Dashboard sesuai role.
2. **Guru Membuka Sesi & Menampilkan QR:**
   - Guru menekan tombol **"Buka QR"** (atau tombol bulat tengah di navbar bawah).
   - Guru memilih **Kelas** & **Mata Pelajaran**, menentukan **batas terlambat** (misal: 15 menit setelah sesi dibuka), lalu klik **"Mulai Sesi Absen"**.
   - Backend membuat baris di tabel `sessions` dengan kode unik `ABS-YYYYMMDD-XXX` dan menerbitkan token QR pertama di tabel `qrtokens` (masa berlaku 60 detik, `isused = false`).
   - Layar Guru menampilkan QR besar, timer hitung mundur 60 detik, indikator status aktif, dan daftar murid yang sudah scan.
3. **Murid Melakukan Scan QR:**
   - Murid menekan tombol bulat tengah **"Scan QR"** di navigasi bawah (atau **"Scan QR →"** pada kartu ringkasan).
   - Kamera terbuka; murid mengarahkan kamera ke QR di layar Guru.
   - Frontend mengirim `token` QR ke endpoint `POST /api/attendance/scan`.
   - Backend menjalankan **Transaksi Atomik PostgreSQL**:
     1. Kunci & update baris token: `UPDATE qrtokens SET isused = true, usedby = $userId, usedat = NOW() WHERE token = $token AND isused = false AND expiresat > NOW() RETURNING ...`.
     2. Jika gagal (token sudah dipakai murid lain atau lewat 60 detik), transaksi dibatalkan dan sistem membalas pesan jelas agar murid scan QR terbaru.
     3. Cek apakah murid sudah absen pada sesi ini (`UNIQUE (sessionid, studentid)`). Jika sudah, tolak duplikasi.
     4. Hitung status otomatis: jika waktu scan `<= latethreshold`, status = **Hadir**; jika lewat, status = **Terlambat**.
     5. Simpan catatan kehadiran ke tabel `attendances`.
     6. Terbitkan **token QR baru** (`seqno + 1`, masa berlaku +60 detik) di tabel `qrtokens`.
   - Layar Guru (melalui polling cepat setiap 1.5 detik) mendeteksi token lama sudah terpakai -> **QR di layar Guru otomatis berganti ke QR baru** + nama & status murid yang baru scan langsung muncul di daftar real-time!
   - Layar Murid langsung menampilkan konfirmasi sukses (Status Hadir/Terlambat, jam tercatat, nama mapel) dan otomatis memperbarui cache Dashboard.
4. **Rotasi Otomatis 60 Detik (Jika Belum Ada yang Scan):**
   - Saat hitung mundur 60 detik di layar Guru mencapai `00`, layar Guru otomatis memanggil `POST /api/sessions/[id]/rotate` untuk menghanguskan token lama dan menerbitkan token baru.

---

### 5. Desain Basis Data (PostgreSQL - Neon)
*Mengikuti standar penamaan tabel tanpa karakter underscore (`_`).*

1. **`users`** (Data akun Admin, Guru, Murid)
   - `id` (`SERIAL PRIMARY KEY`)
   - `usercode` (`VARCHAR(30) UNIQUE NOT NULL`) — contoh: `ADM-202612-001`, `GRU-202612-001`, `MRD-202612-001`
   - `username` (`VARCHAR(50) UNIQUE NOT NULL`)
   - `passwordhash` (`TEXT NOT NULL`)
   - `fullname` (`VARCHAR(120) NOT NULL`)
   - `role` (`VARCHAR(20) NOT NULL`) — `'admin' | 'guru' | 'murid'`
   - `identitynumber` (`VARCHAR(50)`) — NIP / NIS / NIK
   - `classid` (`INTEGER REFERENCES classes(id) ON DELETE SET NULL`) — khusus Murid
   - `phone` (`VARCHAR(30)`)
   - `email` (`VARCHAR(120)`)
   - `avatarcolor` (`VARCHAR(20)`)
   - `isactive` (`BOOLEAN DEFAULT true`)
   - `createdat` (`TIMESTAMPTZ DEFAULT NOW()`)

2. **`classes`** (Master Kelas)
   - `id` (`SERIAL PRIMARY KEY`)
   - `classcode` (`VARCHAR(30) UNIQUE NOT NULL`) — contoh: `KLS-001`
   - `classname` (`VARCHAR(80) NOT NULL`) — contoh: `XI IPA 1`
   - `grade` (`VARCHAR(30)`) — contoh: `Kelas 11`
   - `createdat` (`TIMESTAMPTZ DEFAULT NOW()`)

3. **`subjects`** (Master Mata Pelajaran)
   - `id` (`SERIAL PRIMARY KEY`)
   - `subjectcode` (`VARCHAR(30) UNIQUE NOT NULL`) — contoh: `MPL-001`
   - `subjectname` (`VARCHAR(100) NOT NULL`) — contoh: `Matematika`
   - `createdat` (`TIMESTAMPTZ DEFAULT NOW()`)

4. **`classsubjects`** (Relasi Kelas + Mapel + Guru Pengampu)
   - `id` (`SERIAL PRIMARY KEY`)
   - `classid` (`INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE`)
   - `subjectid` (`INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE`)
   - `teacherid` (`INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE`)
   - `scheduleinfo` (`VARCHAR(100)`) — contoh: `Senin, 07:30 - 09:00`
   - `UNIQUE (classid, subjectid)`

5. **`sessions`** (Sesi Absensi yang Dibuka Guru)
   - `id` (`SERIAL PRIMARY KEY`)
   - `sessioncode` (`VARCHAR(40) UNIQUE NOT NULL`) — format: `ABS-YYYYMMDD-XXX`
   - `classsubjectid` (`INTEGER NOT NULL REFERENCES classsubjects(id) ON DELETE CASCADE`)
   - `teacherid` (`INTEGER NOT NULL REFERENCES users(id)`)
   - `topic` (`VARCHAR(150)`) — contoh: `Pertemuan 4: Aljabar`
   - `status` (`VARCHAR(20) NOT NULL DEFAULT 'active'`) — `'active' | 'closed'`
   - `lateminutes` (`INTEGER NOT NULL DEFAULT 15`)
   - `startedat` (`TIMESTAMPTZ DEFAULT NOW()`)
   - `latethreshold` (`TIMESTAMPTZ NOT NULL`)
   - `closedat` (`TIMESTAMPTZ`)

6. **`qrtokens`** (Token QR 1x Pakai & Berotasi)
   - `id` (`SERIAL PRIMARY KEY`)
   - `sessionid` (`INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE`)
   - `token` (`VARCHAR(120) UNIQUE NOT NULL`)
   - `seqno` (`INTEGER NOT NULL`)
   - `isused` (`BOOLEAN NOT NULL DEFAULT false`)
   - `usedby` (`INTEGER REFERENCES users(id)`)
   - `usedat` (`TIMESTAMPTZ`)
   - `expiresat` (`TIMESTAMPTZ NOT NULL`)
   - `createdat` (`TIMESTAMPTZ DEFAULT NOW()`)

7. **`attendances`** (Catatan Kehadiran Murid)
   - `id` (`SERIAL PRIMARY KEY`)
   - `attendancecode` (`VARCHAR(40) UNIQUE NOT NULL`) — format: `HDR-YYYYMMDD-XXX`
   - `sessionid` (`INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE`)
   - `studentid` (`INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE`)
   - `status` (`VARCHAR(20) NOT NULL`) — `'hadir' | 'terlambat' | 'izin' | 'sakit' | 'alpha'`
   - `scannedat` (`TIMESTAMPTZ DEFAULT NOW()`)
   - `qrtokenid` (`INTEGER REFERENCES qrtokens(id)`)
   - `note` (`TEXT`)
   - `UNIQUE (sessionid, studentid)`

---

### 6. Aturan Validasi & Logika Khusus
1. **Akses Berbasis Peran (Role Guard):**
   - Route/API Generator & Rotasi QR hanya dapat diakses oleh `guru` (pemilik sesi) atau `admin`.
   - Route/API Scan QR hanya dapat diakses oleh `murid` (dan dicek apakah murid termasuk di kelas sesi tersebut, jika murid sudah terdaftar di kelasnya).
   - Route/API Kelola User, Kelas, Mapel, Import CSV hanya dapat diakses oleh `admin`.
2. **Anti-Tabrakan QR (Concurrency Safe):**
   - Pengambilan & pembakaran token QR dilakukan dalam 1 query atomik `UPDATE ... WHERE isused = false AND expiresat > NOW()` di dalam transaksi SQL sehingga tidak mungkin 2 murid memakai 1 token yang sama.
3. **Anti-Duplikasi Absen:**
   - Murid yang sudah tercatat di sesi aktif tidak bisa scan ulang pada sesi yang sama.
4. **Penomoran Sekuensial Otomatis:**
   - Kode sesi `ABS-YYYYMMDD-XXX`, kode hadir `HDR-YYYYMMDD-XXX`, dan kode user `ADM/GRU/MRD-YYYYMM-XXX` dihitung dari `MAX + 1` di backend (bukan `COUNT(*) + 1`) di dalam transaksi agar kebal terhadap penghapusan data.
5. **Pencarian, Filter, & Pagination Backend:**
   - Seluruh tabel rekap, daftar murid/guru, dan riwayat aktivitas mendukung parameter `q`, `filter`, `page`, dan `limit` di backend PostgreSQL.
6. **Import CSV/Excel (Admin):**
   - Admin dapat mengunduh template CSV dan mengunggah file CSV berisi daftar Guru/Murid (mendukung pemisah koma `,` maupun titik koma `;` khas Excel Indonesia) untuk impor massal sekaligus validasi baris per baris.

---

### 7. Rencana Antarmuka (Mengikuti Desain Referensi Gambar)
1. **Halaman Login (`/login`):**
   - Kartu bersih bernuansa Deep Navy & Royal Blue (`#132644` & `#2D7BE5`), input `Username` & `Password` dengan tombol intip password, validasi form, dan info akun demo cepat (opsional/dapat diuji langsung).
2. **Dashboard Utama (`/` - Adaptif per Role, Mengacu Penuh ke Gambar Referensi):**
   - **Header Biru Gradasi:** Avatar pengguna, sapaan `"Halo [Nama],"`, subjudul peran & kelas/mapel, toggle cepat (`ON/OFF` status sesi aktif untuk Guru / Mode Fokus untuk Murid), serta tombol lonceng notifikasi aktivitas terbaru.
   - **Kartu Ringkasan Navy Melayang:**
     * *Murid:* Circular progress ring persentase kehadiran + `"X dari Y Pertemuan Hadir"` + tombol biru mengambang **`Scan QR →`**.
     * *Guru:* Circular progress ring rata-rata kehadiran sesi/hari ini + status sesi aktif + tombol biru mengambang **`Buka QR →`**.
     * *Admin:* Circular progress ring persentase kehadiran sekolah hari ini + total murid/guru aktif + tombol biru mengambang **`Kelola Data →`**.
   - **Menu Utama (Grid 4 Kolom + Tombol Lainnya):**
     * Menggunakan ikon SVG vektor seragam (tanpa emoji berlebihan), kartu menu pertama bergaya Navy aktif, plus badge jumlah/label `"NEW"`.
     * *Murid:* Scan QR, Jadwal/Kelas, Rekap Absen, Data Pribadi (+ Lainnya).
     * *Guru:* Tampil QR, Sesi Aktif, Rekap Kelas, Data Pribadi (+ Daftar Murid, Lainnya).
     * *Admin:* Kelola Akun, Kelas & Mapel, Import CSV, Rekap Sekolah (+ Data Pribadi, Lainnya).
   - **Kartu Horizontal Kelas / Mapel:** Kartu geser horizontal gelap & biru gradasi dengan progress bar kecil dan tombol `"Lihat Semua"`.
   - **Aktivitas Harian:** Daftar riwayat scan/kehadiran terbaru lengkap dengan waktu & badge status.
   - **Navigasi Bawah Mobile + Sidebar/Topbar Responsif PC:**
     * Pada HP: Bottom navigation bar melengkung dengan **tombol tengah bulat biru menonjol** (Scan QR untuk Murid / Tampil QR untuk Guru / Tambah Cepat untuk Admin) + 4 ikon navigasi utama.
     * Pada PC/Laptop: Container responsif lega + opsi layar penuh untuk QR Proyektor.
3. **Halaman Absen Khusus Murid (`/scan`):**
   - Pemindai kamera real-time, panduan frame scan, tombol ganti kamera (depan/belakang), input token manual darurat, serta modal konfirmasi sukses/gagal yang ramah.
4. **Halaman Absen Khusus Guru (`/qr-session`):**
   - Form pilih Kelas, Mapel, Topik Pertemuan, & Batas Terlambat.
   - Saat sesi aktif: **Tampilan QR Besar Ramah Proyektor** (bisa toggle Fullscreen Proyektor), nomor urut QR (`QR #1, #2, ...`), timer hitung mundur 60 detik, indikator real-time `"Menunggu scan..."` / `"Baru masuk: [Nama Murid]!"`, tombol rotasi manual, tombol tutup sesi, dan daftar murid yang sudah hadir + statusnya.
5. **Halaman Rekap & Riwayat (`/rekap`):**
   - Filter tanggal, kelas, status; pencarian nama/NIS; pagination; dan tombol Export CSV.
6. **Halaman Kelola Data Admin (`/admin`):**
   - Tab Users (tambah/edit/hapus/reset password + Import CSV), Tab Kelas, Tab Mapel & Penugasan Guru.
7. **Halaman Data Pribadi (`/profile`):**
   - Lihat informasi akun (`usercode`, `username`, `role`, `NIP/NIS`, `kelas`), edit Nama Lengkap, Email, No HP, warna avatar, serta form Ganti Password.

---

### 8. Kriteria Pengujian (Checklist Verifikasi Pengguna)
- [ ] Login berhasil sebagai **Admin**, **Guru**, dan **Murid** dengan username & password masing-masing.
- [ ] **Murid** hanya melihat halaman **Scan QR** dan tidak bisa mengakses halaman generator QR Guru atau halaman Admin.
- [ ] **Guru** hanya melihat halaman **Tampil QR** (tidak disuruh scan) dan bisa memulai sesi setelah memilih Kelas & Mapel.
- [ ] **1 QR = 1 Murid:** Saat Murid A scan QR #1, status Murid A tercatat Hadir/Terlambat, QR #1 langsung hangus (tidak bisa dipakai Murid B), dan layar Guru otomatis berubah menampilkan QR #2 serta memunculkan nama Murid A secara real-time.
- [ ] Jika tidak ada murid yang scan selama 60 detik, QR otomatis berubah menjadi token baru.
- [ ] **Admin** dapat menambah data dan mengimport CSV Guru/Murid, lalu datanya langsung tersimpan di database **Neon**.
- [ ] Halaman **Data Pribadi** dapat memperbarui profil dan password, serta tetap tersimpan setelah reload halaman.
- [ ] Tampilan di HP menyerupai gambar referensi (header gradasi, kartu navy ring progress, menu grid 4 kolom, horizontal cards, bottom nav dengan tombol tengah menonjol) dan tetap rapi di laptop/proyektor.

---
## ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)
*(Diperbarui otomatis oleh ZettBOT setiap kali ada implementasi atau revisi selesai)*

- **Status Arsitektur & Lingkungan Aktif:** Terimplementasi penuh (Next.js 15 App Router + TypeScript + Tailwind CSS + `@neondatabase/serverless` PostgreSQL). Siap diupload manual ke Neon (`database/schema.sql`) dan GitHub/Vercel (`DATABASE_URL`, `AUTH_SECRET`).
- **Skema Kolom Database Terkini:** 8 tabel aktif tanpa karakter underscore di `database/schema.sql`: `appsettings`, `classes`, `users`, `subjects`, `classsubjects`, `sessions`, `qrtokens`, `attendances` dengan auto-bootstrap idempoten di `src/lib/bootstrap.ts`.
- **Logika Bisnis & Formula Hitung Aktif:**
  - Single-Use QR Token atomik di `src/app/api/attendance/scan/route.ts` (`UPDATE qrtokens ... WHERE isused = false AND expiresat > NOW()`), masa berlaku 60 detik per token, rotasi otomatis setelah scan sukses atau countdown habis (`/api/sessions/[id]/rotate`).
  - Status `hadir` vs `terlambat` dihitung berdasarkan `NOW() <= latethreshold`.
  - Penomoran unik `ABS-YYYYMMDD-XXX`, `HDR-YYYYMMDD-XXX`, `ADM/GRU/MRD-YYYYMM-XXX`, `KLS-XXX`, `MPL-XXX` menggunakan `MAX + 1` di `src/lib/codegen.ts`.
  - Client-side in-memory cache (`src/lib/client-cache.ts`) aktif pada Dashboard, Daftar Kelas, dan Rekap dengan invalidasi otomatis saat mutasi.
- **Log Pembaruan Resmi:**
  - `v1.0 (Draft PRD)`: Penyusunan blueprint awal berdasarkan wawancara kebutuhan & referensi visual pengguna.
  - `v1.1 (Initial Implementation)`: Pembuatan penuh seluruh halaman (Login, Dashboard sesuai referensi visual, Scan QR Murid, Tampil QR Guru + Mode Proyektor, Daftar Kelas, Rekap + CSV Export, Panel Admin + Import CSV, Data Pribadi) serta seluruh API Neon PostgreSQL.

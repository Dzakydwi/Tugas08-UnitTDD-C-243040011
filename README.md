# Tugas 08 — Pengujian Unit dan TDD (Paket Kasus U8 v1.0)

- **Nama:** Dwi Dzaky Wibowo
- **NPM:** 243040011
- **Kelas:** C
- **Mata Kuliah:** IF21W0504 - Verifikasi dan Validasi Perangkat Lunak
- **Paket Kasus:** U8 v1.0 (Adaptasi Enrollment Kata AE-06)

## Kebutuhan Runtime & Kakas
- **Runtime:** Node.js (ESM / `"type": "module"`)
- **Test Runner:** `node:test` dan `node:assert/strict` (bawaan Node.js, tanpa dependensi eksternal)

## Instalasi
Proyek ini menggunakan modul bawaan Node.js sehingga tidak memerlukan instalasi paket pihak ketiga (`node_modules`). Pastikan Node.js sudah terpasang, lalu masuk ke direktori proyek:
bash & powershell
cd Tugas-08-UnitTDD-C-243040011

## Perintah Pengujian
-menjalankan seluruh unit test:

bash/powershell
"npm test"

-Menjalankan satu unit test tertentu:

bash/Powershell
"node --test --test-name-pattern="UT03"


## Cara Menjalankan Uji Mutation
Buka src/submitEnrollment.js pada salinan atau branch sementara.

Hapus sementara blok pengecekan kesamaan fingerprint 
(if (existing.fingerprint !== fingerprint) { return { code: 'IDEMPOTENCY_CONFLICT' }; }).

Jalankan test konflik payload:

Bash
node --test --test-name-pattern="UT03"

Verifikasi bahwa UT03 gagal dengan AssertionError karena mengembalikan OK alih-alih IDEMPOTENCY_CONFLICT.

Kembalikan kode pengecekan fingerprint ke versi benar dan jalankan ulang npm test.
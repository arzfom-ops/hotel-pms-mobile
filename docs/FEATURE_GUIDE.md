# Panduan Fitur Hotel PMS Mobile

Dokumen ini adalah referensi resmi operasional dan arsitektural untuk Hotel PMS Mobile.
Isinya menjelaskan **apa** setiap modul, **mengapa** dipakai, **bagaimana** alur kerjanya di layar,
**data apa** yang menyimpan kebenaran, dan **apa dampaknya** ke sistem serta laporan.

Panduan ini ditulis untuk dua pembaca sekaligus:

- **Operasional hotel** (front office, kasir, finance, housekeeping, owner) yang memakai aplikasi setiap hari.
- **Engineer** yang merawat repo ini dan perlu tahu di mana aturan bisnis disimpan.

Versi aplikasi: **v1.15.0**. Migrasi terakhir: `supabase/migrations/0026_cashier_shift_sop.sql`.
Release v1.15.0 membawa prosedur kasir front office ke standar hospitality. Tiga hal baru, satu
perbaikan. **Pertama, cash drop di tengah shift (`Setor Brankas`)**: kasir bisa menyetor uang laci ke
brankas kapan pun tanpa menutup shift, lengkap dengan nomor amplop, nama saksi/supervisor, dan catatan;
setiap drop tersimpan di tabel baru `shift_cash_drops` (RLS per properti) dan otomatis mengurangi
ekspektasi kas laci. **Kedua, City Ledger & Refund**: metode pembayaran kini punya `CITY_LEDGER` untuk
tagihan perusahaan / corporate / OTA yang ditagih Finance, dan kasir dapat mencatat **refund**
(`payments.is_refund = true`) dengan alasan wajib — refund tunai langsung mengurangi ekspektasi setoran
shift. **Ketiga, Tutup Shift SOP**: modal awal yang tinggal di laci (cash float) dipisahkan tegas dari
uang setoran (remittance), sistem menghitung `Ekspektasi Tunai di Laci = Float + Tunai Masuk − Refund
Tunai − Mid-Shift Drop` dan `Ekspektasi Uang Setoran = Tunai Masuk − Refund Tunai − Mid-Shift Drop`,
selisih over/short **wajib** diberi alasan tertulis, dan lima poin checklist SOP harus dicentang sebelum
tombol **Tutup Shift** aktif (ditegakkan juga di server, bukan hanya di layar). Dua dokumen cetak baru
menemani: **Sales Summary per Shift** (breakdown charge non-void per kategori + ringkasan void/rebate
internal) dan **Cashier Summary per Shift** (arus kas per metode, cash float, drop, setoran, variance,
tiga blok tanda tangan), plus **EOD Bundle** di layar Night Audit yang menggabungkan seluruh shift satu
tanggal buku ke dalam satu PDF siap accounting. Perbaikannya: **Guest Invoice tidak lagi menampilkan
charge yang di-void**. Baris `is_voided = true` tetap terlihat bergaris coret + badge **VOID** di Folio
internal dan laporan audit, tetapi tidak ikut subtotal, pajak, maupun grand total invoice/PDF tamu —
sementara baris **Rebate** tetap tampil sebagai item negatif sesuai standar akuntansi hotel.

Release v1.14.3 membereskan dua hal yang selama ini membuat angka kamar tidak cocok dengan struk tamu.
Pertama, **Night Audit kini memposting tarif malam yang sebenarnya**. Sebelumnya `run_night_audit()` dan
`run_auto_night_audit_for_property()` membagi `room_total` rata untuk semua malam, sehingga stay
Rp 350.000 (Jumat) + Rp 250.000 (Sabtu) diposting **Rp 300.000 dua kali** dan laporan harian melihat
dua malam yang identik. Sekarang setiap malam dibaca dari rincian `reservations.nightly_rates`
(cocokkan tanggal ISO, lalu indeks malam `business_date - check_in`), dengan fallback bersih ke
`coalesce(room_rate, round(room_total / nights, 2))` untuk stay tarif datar atau perpanjangan di luar
rincian. `amount` (kamar Nett) dan `tax_amount` (service charge + PB1) dihitung proporsional terhadap
tarif malam itu, sehingga jumlah semua malam tetap sama dengan `total_amount` reservasi, malam Rp 0
Complimentary / House Use tetap Rp 0 dan tetap dihitung di `zero_rate_nights`, dan `room_revenue_nett`,
`breakfast_revenue_nett`, `arr`, serta `revpar` tetap memakai rumus yang sama. Kedua, **Edit Reservasi
mengunci malam yang sudah lewat atau sudah diposting**: malam sebelum `properties.current_business_date`
dan malam yang sudah punya baris folio `is_room_night_charge` aktif tampil read-only dengan badge
**Terkunci • Sudah di-posting**, **Samakan semua malam** hanya menyentuh malam yang belum terkunci, dan
`updateReservation` menegakkan aturan yang sama di server lalu menghitung ulang `room_total`, service
charge, PB1, dan `total_amount` dari gabungan malam terkunci + malam yang diubah. Satu perbaikan
konsistensi ikut dikirim: saat **Atur Harga per Malam** dibuka atau malam-malamnya berbeda — termasuk
pada reservasi `IN_HOUSE` dan `CONFIRMED` — input datar **Tarif per Malam (Rp)** disembunyikan dan
diganti pil read-only **Tarif Kustom per Malam • Rata-rata Rp X/malam**, jadi tidak ada lagi dua input
tarif yang saling bertentangan.
Release v1.14.2 mengubah **Ketentuan Menginap (House Rules)** dari teks mati menjadi data milik properti.
Dulu enam poin ketentuan Indonesia yang sama tertanam di Registration Card, sementara kotak tanda tangan
check-in mencetak ringkasan tiga baris yang berbeda — hotel dengan check-out pukul 13:00, larangan hewan,
atau deposit wajib tidak punya cara menyebutkannya. Sekarang Owner mengedit satu daftar berurutan di
**Settings → Profil Properti → Ketentuan Menginap (House Rules)**: ubah teks tiap poin, **+ Tambah Poin**,
hapus poin, geser dengan tombol Naik/Turun, atau tekan **Reset ke Default**. Kolom
`properties.house_rules` bersifat nullable dan **`null` berarti enam ketentuan bawaan**, sehingga properti
lama maupun partner baru langsung jalan tanpa backfill. Satu checkbox, **Tampilkan juga di Konfirmasi
Reservasi (PDF)**, menentukan apakah surat konfirmasi ikut mencetak blok ketentuan ringkas — default
`false`, jadi surat konfirmasi tetap sama seperti v1.14.1. Daftar yang sama kini dipakai **Guest
Registration Card**, **modal Tanda Tangan Check-In**, dan **halaman QR publik** (lewat
`get_signature_request()`), sehingga tamu membaca dan menandatangani ketentuan hotel yang sebenarnya.
Satu perbaikan kosmetik ikut dikirim: top bar desktop tidak lagi menampilkan tombol ganda
**`+ Booking / Walk-in`** di samping pil status shift; tombol **`+ Walk-in / Booking`** yang berfungsi di
header Today tetap ada, dan tidak ada layout mobile atau pemicu booking mobile yang berubah.
Release v1.14.1 memindahkan pemindaian identitas ke jalur **AI**: foto KTP/paspor yang sudah dikompres
dikirim ke `POST /api/ocr/ktp`, lalu server mencoba antrean model vision `:free` OpenRouter
(`google/gemma-3-27b-it:free`, `qwen/qwen2.5-vl-72b-instruct:free`,
`meta-llama/llama-3.2-11b-vision-instruct:free`, `openrouter/free`) sampai ada yang mengembalikan JSON
valid. Hasilnya mengisi **Title**, **Kewarganegaraan**, **Nama Lengkap**, dan **No. KTP / Paspor** dalam
hitungan detik. Tidak ada yang hilang dari v1.8: bila `OPENROUTER_API_KEY` kosong, semua model kena
`429`/`5xx`/timeout, atau JSON tidak terbaca, browser **otomatis** menjalankan OCR lokal `tesseract.js`
tanpa pesan error — petugas hanya melihat catatan halus *"Dipindai via AI"* atau *"Dipindai via OCR
lokal"*. Foto tetap diproses **hanya di memori**: tidak disimpan di Storage, tidak ditulis ke disk, dan
tidak pernah di-log. Paspor asing kini ikut terbaca (nomor paspor, kode negara 3 huruf, dan title dari
kolom sex).
Release v1.14.0 menutup empat friksi harian front office. Pertama, **tamu repeater** tidak perlu tanda
tangan dua kali: kartu **Gunakan TTD Tersimpan (Tamu Repeater)** memakai ulang `signature_path` yang
sudah ada (tanpa mengunggah file baru) setelah FO memverifikasi KTP/ID fisik lewat checkbox wajib —
`signature_reused_from` dan `signature_verified_by` mencatat asal tanda tangan dan staf yang
memverifikasi. Kedua, **Tarif per Malam** tidak lagi bertabrakan dengan input tarif datar: begitu
**Atur Harga per Malam** dibuka (atau malam-malamnya sudah berbeda), input tarif datar diganti pil
read-only **Tarif Kustom per Malam • Rata-rata Rp X/malam** sehingga daftar `Malam 1`, `Malam 2`, …
menjadi satu-satunya sumber kebenaran. Ketiga, **Segmen Pasar** menjadi master data penuh: Owner dapat
**membuat, mengubah, dan menghapus** semua segmen (termasuk tujuh segmen default) plus toggle
**Izinkan Tarif Rp 0 (Complimentary / House Use)**; segmen yang masih dipakai reservasi ditolak dengan
pesan `SEGMENT_IN_USE`. Keempat, **Folio** mendapat dua koreksi standar hospitality: **Void** untuk
tagihan hari ini (wajib alasan, tidak pernah dihapus permanen) dan **Rebate** berupa baris negatif
untuk tagihan yang sudah terkunci Night Audit, lengkap dengan badge `VOID` / `REBATE` di layar.
Release v1.13.2 menyeragamkan **Sumber Booking** menjadi delapan sumber standar industri perhotelan —
`Walk-In`, `Phone / WA`, `Email`, `Direct Website`, `Social Media`, `Sales`, `Travel Agent`, dan `OTA`
(nama channel seperti `Tiket.com` atau `Traveloka`). Front office memilih sumber di modal Reservasi
Baru maupun Edit Reservasi, dan semua label di Today, detail reservasi, dokumen tamu, serta laporan
**Komposisi Sumber Tamu** memakai kalimat bersih yang sama — kunci mentah seperti `WALK_IN` atau
`PHONE_WA` tidak pernah tampil ke pengguna. Release v1.13.1 menambahkan **Mode Night Audit Manual vs Otomatis** dan **pemilih zona waktu
Indonesia (WIB / WITA / WIT)**. Hotel yang memilih **Otomatis** tidak perlu lagi menutup buku
manual: begitu jam 00:00 lokal properti lewat, tanggal buku maju sendiri — shift kasir yang masih
terbuka dan tamu yang belum check-in **dibiarkan** untuk staf pagi. Release v1.13.0 menyelesaikan
tiga hal yang paling sering ditanyakan front office. Pertama,
**harga per malam** untuk menginap 2 malam atau lebih (weekday vs weekend, potongan malam tertentu)
tanpa memecah reservasi menjadi beberapa booking. Kedua, pemisahan tegas antara **Konfirmasi
Reservasi (PDF)** dan **Kirim Bill (WA)**: tombol lama `Salin Konfirmasi WA` diganti surat konfirmasi
siap cetak A4/A5, dan tombol `Kirim WA` diganti nama menjadi **Kirim Bill (WA)**. Ketiga,
**kerahasiaan tarif OTA** pada semua dokumen yang dilihat tamu: tarif kamar ditampilkan sebagai
`OTA`, sedangkan biaya tambahan tetap Rupiah. Release v1.12.2 membawa menu profil header; v1.12.1
CRUD penuh kamar dan penugasan staf multi-cabang; v1.12.0 multi-properti dan manajemen akun staf;
v1.11.0 SaaS partner, langganan, dan konsol Pemilik Sistem. Untuk riwayat keputusan produk, lihat
[`docs/PRD.md`](./PRD.md).

---

## Peta Cepat Pilar

| # | Pilar | Halaman utama | Tabel inti |
| --- | --- | --- | --- |
| 1 | Pricing & Paket (Rate Plan vs Meal Plan vs Market Segment) | `/settings`, modal Reservasi Baru, Edit Reservasi | `rate_plans`, `meal_plans`, `reservations` |
| 2 | Reservasi & Paperless Check-In (Scan KTP/Paspor AI + OCR lokal, alamat, TTD hybrid) | `/dashboard`, `/reservations/[id]`, `/sign/[token]` | `guests`, `reservations`, storage `guest-ids`, `guest-signatures` |
| 3 | Folio Utama & Folio Kedua (dynamic folio, move charges/payments) | `/reservations/[id]` | `folio_charges`, `payments` (`folio_window`) |
| 4 | Shift Kasir & Rekonsiliasi Transparan | `/finance`, header shift pill | `shifts`, `payments` |
| 5 | Night Audit & Posting Date Lock | `/finance` tab Night Audit | `night_audits`, `properties.current_business_date`, trigger posting |
| 6 | Platform SaaS, Langganan & Admin Pemilik Sistem | `/register`, `/login`, `/admin/login`, `/admin`, `/settings` | `properties` (kolom langganan), `platform_admins`, `rooms` |
| 7 | Multi-Properti, Onboarding Terbantu & Manajemen Staf (v1.12) | header aplikasi, `/admin` (+ Tambah Hotel Partner), `/settings` → Peran & Tim | `property_memberships`, `user_active_property`, `staff`, `roles` |
| 8 | CRUD Kamar & Assign Cabang Staf (v1.12.1) | `/settings` → Kamar & Kategori, `/settings` → Peran & Tim | `rooms`, `reservations`, `property_memberships`, `roles` |
| 9 | Menu Profil Header: Edit Nama, Ubah Password & Keluar (v1.12.2) | avatar kanan atas header (mobile & desktop) | `staff`, `property_memberships`, `auth.users` (Supabase Auth) |
| 10 | Harga per Malam, Konfirmasi Reservasi (PDF) & Kerahasiaan Tarif OTA (v1.13) | modal Reservasi Baru & Edit Reservasi, `/reservations/[id]` (Konfirmasi, Reg. Card, Print Bill, Kirim Bill WA) | `reservations.nightly_rates`, `reservations.room_rate`, `reservations.room_total` |
| 11 | Mode Night Audit Manual vs Otomatis & Zona Waktu WIB/WITA/WIT (v1.13.1) | `/register`, `/admin` (+ Tambah Hotel Partner), `/settings` → Profil properti, `/finance` tab Night Audit | `properties.night_audit_mode`, `properties.timezone`, `night_audits.run_by_label` |
| 12 | Sumber Booking Terstandar — 8 sumber + label seragam (v1.13.2) | modal Reservasi Baru & Edit Reservasi, `/dashboard` (Today cards), `/reservations/[id]`, `/reports` → **Komposisi Sumber Tamu** | `reservations.source`, `reservations.ota_name` |
| 13 | Tamu Repeater — Pakai Ulang TTD Tersimpan (v1.14.0) | `/dashboard` → **Tanda Tangan Check-In**, `/reservations/[id]` | `reservations.signature_path`, `reservations.signature_reused_from`, `reservations.signature_verified_by`, `get_guest_latest_signature()` |
| 14 | Segmen Pasar Dinamis, Tarif Rp 0 & Folio Void/Rebate (v1.14.0) | `/settings` → Segmen Pasar, modal Reservasi Baru, `/reservations/[id]` tab Folio | `market_segments`, `folio_charges.is_voided` / `is_rebate`, `void_folio_charge()`, `rebate_folio_charge()` |
| 15 | Scan KTP/Paspor AI — OpenRouter multi-model `:free` + fallback OCR lokal (v1.14.1) | modal Reservasi Baru & Edit Reservasi (`Scan KTP`) | `guests` (tidak berubah), `/api/ocr/ktp`, `OPENROUTER_API_KEY` |

Aturan besar yang selalu berlaku:

1. **Uang dan stok** tidak pernah ditulis langsung dari browser. Semua lewat server action
   (`src/app/actions/`) dengan JWT pengguna dan RLS per properti.
2. **Snapshot** mengalahkan konfigurasi terkini. Reservasi menyimpan tarif, pajak, meal plan, dan
   rate plan pada saat booking, sehingga perubahan konfigurasi tidak menulis ulang tagihan historis.
3. **Audit** tidak boleh hilang. Perubahan tarif, pindah kamar, edit reservasi, force check-out, dan
   pemisahan folio meninggalkan jejak aktor, alasan, dan waktu.

---

## 1. Pricing & Paket (Rate Plan vs Meal Plan vs Market Segment)

### 1.1 Arti & Definisi

- **Rate Plan** = paket harga komersial. Menentukan **bagaimana tarif kamar dihitung** dari
  `room_types.base_rate`. Contoh: `BAR` (publish/normal), `CORP` (diskon korporat), `PROMO`
  (diskon promo).
- **Meal Plan** = paket konsumsi, khususnya sarapan. Menentukan **apakah sarapan termasuk** dan
  berapa **breakfast pax** serta **alokasi sarapan (Nett)** yang dipakai untuk split laporan.
  Contoh: `RO` (Room Only), `RB` (Room Breakfast).
- **Market Segment** = asal/segmen tamu. Menentukan **klasifikasi komersial** booking.
  Nilai yang dipakai: `WALK_IN`, `INDIVIDUAL`, `CORPORATE`, `GOVERNMENT`, `OTA`, `TRAVEL_AGENT`,
  `VIP`.

Ketiganya **berdiri sendiri**:

| Dimensi | Menjawab pertanyaan | Tidak menjawab |
| --- | --- | --- |
| Rate Plan | Berapa harga kamar per malam? | Sarapan |
| Meal Plan | Sarapan termasuk atau tidak? Berapa pax? | Harga kamar |
| Market Segment | Booking ini masuk segmen apa? | Harga kamar atau sarapan |

### 1.2 Kegunaan

- **Konsistensi harga**: front desk tidak lagi mengetik tarif dari nol untuk setiap booking.
  Pilih `CORP`, sistem menawarkan base rate −10%.
- **Negosiasi tetap mungkin**: tarif hasil hitungan rate plan muncul di kolom `Tarif / Malam` dan
  tetap bisa diubah manual. Perubahan manual dicatat sebagai `RATE_OVERRIDE` dengan alasan.
- **Sarapan tidak mengubah total tagihan tamu**: alokasi sarapan adalah **split internal** untuk
  laporan, bukan biaya tambahan. Total paket (`reservations.total_amount`) tidak berubah.
- **Segmentasi laporan**: rate plan yang punya `default_segment` otomatis menyarankan segmen pasar
  (misal `CORP` → `CORPORATE`), sehingga laporan segmen dan revenue mix lebih rapi.
- **Audit komersial**: `rate_plan_code` disimpan sebagai snapshot sehingga invoice dan laporan lama
  tetap terbaca walaupun rate plan kemudian diganti nama atau dinonaktifkan.

Rumus modifier (fungsi murni `applyRatePlanModifier` di `src/lib/rates.ts`):

```
PERCENT : tarif = base_rate × (1 + modifier_value / 100)
AMOUNT  : tarif = base_rate + modifier_value
Hasil   : max(0, dibulatkan 2 desimal)
```

Contoh: base rate `Rp 600.000`, `CORP` `PERCENT -10` → `Rp 540.000`.
Contoh: base rate `Rp 600.000`, modifier `AMOUNT -25.000` → `Rp 575.000`.

### 1.3 Alur UX

**Settings → Kamar & Kategori → Rate plans** (butuh `settings.manage`):

1. **Tambah** (`+ Add`) membuka bottom sheet: `code`, `name`, `modifier_type` (`PERCENT`/`AMOUNT`),
   `modifier_value`, `room_type_id` opsional, dan `default_segment` opsional.
2. **Edit** membuka sheet yang sama dengan nilai terisi. Perubahan tidak mengubah reservasi lama.
3. **Aktifkan / Nonaktifkan** memakai tombol toggle. Rate plan nonaktif tidak muncul untuk booking
   baru, tetapi tetap valid untuk reservasi yang sudah memakainya.
4. Kode duplikat menghasilkan pesan ramah: *"Kode rate plan CORP sudah dipakai. Gunakan kode lain
   atau edit rate plan yang sudah ada."*

**Reservasi Baru (`ReservationModal`)**:

1. Pilih **Kategori Kamar** terlebih dahulu.
2. Dropdown **Rate Plan** hanya berisi rate plan **aktif** yang berlaku untuk kategori tersebut
   (`room_type_id IS NULL` atau sama dengan kategori terpilih).
3. Memilih rate plan langsung menghitung ulang `Tarif / Malam` dari `base_rate` + modifier.
4. Jika rate plan punya `default_segment` dan segmen itu aktif di properti, **Segmen Pasar**
   otomatis terpilih. Front desk masih bisa menggantinya.
5. Front desk boleh menimpa tarif secara manual untuk negosiasi; nilai itu yang dikirim ke server.
6. Dropdown **Meal Plan** hanya berisi meal plan aktif. Memilih `RB` menampilkan preview
   `Sarapan N pax` dan `Alokasi sarapan (Nett)`. Memilih `RO` menampilkan `Room only`.
7. Setiap kali modal dibuka ulang, `ratePlanId` dan `mealPlanId` direset ke kondisi awal sehingga
   tidak ada sisa pilihan dari transaksi sebelumnya.

**Edit Reservasi (`EditReservationSheet`)**:

1. Dropdown **Rate Plan** menampilkan rate plan aktif yang berlaku untuk kategori kamar, ditambah
   rate plan historis reservasi tersebut (ditandai `(nonaktif)` bila sudah dimatikan).
2. Mengubah rate plan **menawarkan** tarif hasil hitungan; kolom tarif tetap bisa diedit manual.
3. Bila tarif berubah, alasan perubahan tarif wajib diisi dan dicatat sebagai `RATE_OVERRIDE`.
4. Meal plan mengikuti aturan yang sama dengan Reservasi Baru: hanya yang aktif yang bisa dipilih,
   kecuali meal plan yang sudah menempel di reservasi tersebut.

### 1.4 Relasi Data

```
room_types.base_rate
      │
      ▼
rate_plans (modifier_type, modifier_value, room_type_id, default_segment, is_active)
      │  1..n
      ▼
reservations.rate_plan_id  ──▶  rate_plans.id
reservations.rate_plan_code ─▶  snapshot rate_plans.code

meal_plans (code, includes_breakfast, breakfast_rate_per_pax, is_default, is_active)
      │  1..n
      ▼
reservations.meal_plan_id, meal_plan_code, breakfast_pax,
             breakfast_rate_per_pax, breakfast_allocation

properties.active_segments / default_segment
      │
      ▼
reservations.segment
```

- `rate_plans.default_segment` memakai kosakata **huruf besar** yang sama dengan
  `reservations.segment` dan `properties.default_segment` (`'CORPORATE'`, `'VIP'`, dst).
- `reservations.rate_plan_code` di-backfill dari `rate_plans.code` untuk data lama yang sudah punya
  `rate_plan_id`, sehingga Folio dan Invoice lama langsung ikut terbaca.
- Seed default per properti: `BAR` (`PERCENT 0`, segmen `null`), `CORP` (`PERCENT -10`, segmen
  `CORPORATE`), `PROMO` (`PERCENT -15`). Properti baru mendapatkannya lewat `bootstrap_property()`.
- **Room Only / Room Breakfast tidak pernah masuk `rate_plans`**; keduanya hanya ada di
  `meal_plans`.

### 1.5 Pengaruh ke Sistem & Laporan

- **Total tagihan tamu** dihitung dari `room_rate` yang dipakai (hasil rate plan atau override),
  lalu `computeCharges()` menambahkan service charge dan PB1 sesuai konfigurasi properti.
- **Alokasi sarapan** dibatasi `≤ reservations.total_amount`. Nilai ini hanya memecah paket di
  laporan: `alokasi kamar = total_amount − breakfast_allocation`.
- **Laporan Revenue** menampilkan tabel **Revenue by rate plan** dan kolom **Rate Plan** di tabel
  **Room Revenue Breakdown** (nama baru v1.10.5, sebelumnya *VHP Inclusive Split*) serta detail
  reservasi. Dengan begitu komposisi komersial tetap terlihat setelah booking ditutup.
- **Folio, Invoice, dan Kwitansi/WhatsApp** menampilkan `Rate Plan` di samping `Meal Plan` dan
  `Segmen`.
- **Night Audit** tetap memakai formula revenue split v1.3: pendapatan kamar Nett dan pendapatan
  sarapan Nett dipisah dari `total_amount`, bukan ditambahkan.
- **Channel Manager**: payload OTA boleh mengirim `rate_plan_code`, `meal_plan_code`, dan
  `breakfast_pax`. Bila meal plan tidak dikenal, `cm_ingest_booking()` jatuh ke default properti
  (perilaku lama `RO`/`0` tetap aman untuk integrasi yang belum diperbarui).

---

### 1.6 Segmen Pasar Dinamis + `Izinkan Tarif Rp 0` (v1.14.0)

Sejak v1.14.0 segmen pasar bukan lagi enum tertutup di kode, melainkan **master data per properti** di
`public.market_segments`. Owner (`settings.manage`) membuka **Settings → Segmen Pasar** dan dapat:

- **Tambah** segmen baru (nama + kode otomatis `HURUF_BESAR_GARIS_BAWAH`, keterangan).
- **Edit** nama dan keterangan semua segmen, termasuk tujuh segmen default v1.4.
- **Hapus** segmen — ditolak dengan pesan `SEGMENT_IN_USE` bila segmen itu masih dipakai reservasi,
  karena laporan historis membaca `reservations.segment`. Solusi yang disarankan: **nonaktifkan**.
- **Nonaktifkan / aktifkan** segmen: hanya segmen aktif yang muncul di modal reservasi, tetapi nilai
  lama tetap valid di reservasi historis.
- **Toggle `Izinkan Tarif Rp 0 (Complimentary / House Use)`**: hanya segmen dengan flag ini yang boleh
  menyimpan tarif kamar Rp 0.

Aturan penting:

1. Minimal satu segmen harus aktif dan tepat satu segmen menjadi **default** per properti.
2. Setiap perubahan disalin ke `properties.active_segments` / `properties.default_segment` sehingga
   modal reservasi, rate plan, dan laporan tetap membaca satu sumber kebenaran.
3. `reservations_segment_check`, `properties_default_segment_check`, dan
   `rate_plans_default_segment_check` sekarang hanya memeriksa format slug (`^[A-Z][A-Z0-9_]{1,31}$`),
   bukan daftar tertutup.
4. Segmen `VIP`, `COMPLIMENTARY`, dan `HOUSE_USE` lahir dengan `allow_zero_rate = true`.
5. **Night Audit** (manual maupun otomatis) memposting kamar Rp 0 dengan bersih dan mengembalikan
   `zero_rate_nights` pada hasil RPC-nya, sehingga tamu kompliman tidak pernah memblokir tutup buku.

---

## 2. Reservasi & Paperless Check-In (KTP/Paspor AI + OCR Lokal, Alamat, & TTD Digital Hybrid)

### 2.1 Arti & Definisi

- **Reservasi** = komitmen menginap untuk satu tamu, satu kategori kamar, dan satu rentang tanggal.
  Kamar fisik boleh belum ditentukan (`room_id` NULL) untuk *advance booking*.
- **Scan KTP/Paspor AI** = pembacaan e-KTP atau paspor oleh model vision `:free` OpenRouter melalui
  route server `POST /api/ocr/ktp`. Hanya **salinan terkompresi 1024 px / JPEG 75%** yang dikirim, di
  dalam badan request, lalu dibuang setelah ekstraksi; server tidak menyimpan foto, tidak menulis file
  sementara, dan tidak mencatat isi gambar di log.
- **KTP OCR lokal (fallback permanen)** = pembacaan e-KTP memakai `tesseract.js` **di browser**, tetap
  ada dan berjalan otomatis ketika AI tidak tersedia (tanpa API key, `429`/`5xx`, timeout, JSON tidak
  terbaca, atau pengguna belum login / Demo Mode). Di jalur ini foto tidak keluar dari perangkat sama
  sekali.
- **Pendinginan gambar** = capture dikompresi maksimal 1000 px / JPEG 70% sebelum upload.
- **TTD digital hybrid** = tamu menandatangani di kanvas perangkat front desk **atau** memindai QR
  dan menandatangani di ponselnya sendiri melalui halaman publik `/sign/[token]`.
- **Paperless** = tidak ada kertas registrasi; ringkasan kartu registrasi, tanda tangan, dan bukti
  check-in tersimpan digital pada reservasi.

### 2.2 Kegunaan

- **Cepat di depan tamu**: NIK, nama, alamat, dan kewarganegaraan terisi otomatis dari KTP; petugas
  hanya mengoreksi bila perlu.
- **Tidak ada duplikat tamu**: pencarian GCF (Guest Card File) mencocokkan nama, telepon, dan NIK.
  Bila NIK hasil scan sudah terdaftar, profil lama dipakai ulang.
- **Alamat lengkap**: alamat e-KTP (jalan, RT/RW, kelurahan, kecamatan) disimpan di
  `guests.address` dan tetap bisa diedit manual.
- **Kepatuhan & bukti**: tanda tangan tamu tersimpan sebagai PNG privat, dengan waktu tanda tangan
  dan token QR sekali pakai.
- **Check-in tetap aman**: reservasi menjadi `IN_HOUSE` hanya setelah tanda tangan tersedia (kanvas)
  atau setelah tamu menyelesaikan halaman tanda tangan (QR).

### 2.3 Alur UX

**Reservasi Baru (`/dashboard` → Reservasi Baru)**:

1. Cari tamu lewat kolom GCF. Hasil menampilkan jumlah menginap dan badge **BLACKLIST** bila ada.
   Memilih hasil memakai `guest_id` lama.
2. Tekan **Scan KTP**. Muncul status *"Memindai KTP…"*, lalu:
   - **AI tersedia** → **Title** (bila terdeteksi), **Kewarganegaraan**, **Nama Lengkap**, dan
     **No. KTP / Paspor** terisi, dengan catatan halus *"Dipindai via AI — periksa & koreksi sebelum
     menyimpan."*
   - **AI gagal / tidak dikonfigurasi** → OCR lokal langsung berjalan tanpa interupsi dan catatan
     berubah menjadi *"Dipindai via OCR lokal — periksa & koreksi sebelum menyimpan."* OCR lokal juga
     mengisi **Alamat**.
3. Lengkapi tanggal, kategori kamar, nomor kamar (opsional), dewasa/anak, rate plan, meal plan,
   segmen, jaminan, deposit, dan catatan.
4. Dua tombol:
   - **Simpan Reservasi** → status `CONFIRMED`.
   - **Simpan & Check-In ⚡** → hanya aktif untuk kamar `CLEAN` hari ini; setelah tersimpan, folio
     membuka gerbang tanda tangan.
5. Setelah tersimpan, pengguna diarahkan ke `/reservations/[id]`.

Sejak v1.10.5 header modal hanya menampilkan **Reservasi Baru** (badge hijau **VHP** dihapus) dan blok
**Detail Menginap & Kamar** tidak lagi memuat subtitle *Anti-overlap otomatis*; aturan anti-overlap
tetap berjalan di server saat kamar dipilih dan reservasi disimpan.

**Check-In & Tanda Tangan (`/reservations/[id]`)**:

1. Petugas menekan **Check-In**.
2. Bila belum ada tanda tangan, muncul modal tanda tangan:
   - **Kanvas**: tamu menandatangani langsung di perangkat front desk (hybrid baseline).
   - **QR**: tamu memindai QR, membuka `/sign/[token]` tanpa login, melihat ringkasan kartu
     registrasi, lalu menandatangani di ponselnya.
3. Status reservasi berubah menjadi `IN_HOUSE`, kamar menjadi `OCCUPIED`.
4. Tanda tangan dapat dilihat kembali dari folio lewat signed URL berumur pendek.

### 2.4 Relasi Data

```
guests (title, nationality, full_name, phone, email, id_number, address,
        is_blacklisted, blacklist_reason, id_card_path)
   │ 1..n
   ▼
reservations (code, guest_id, room_id, room_type_id, rate_plan_id, meal_plan_id,
              check_in, check_out, nights, adults, children, source, ota_name,
              status, guarantee_type, segment, room_rate, room_total,
              service_charge, pb1, total_amount, deposit_amount,
              signature_path, signed_at, signature_token, signature_token_expires_at)
```

- **Storage privat `guest-ids`**: objek `{property_id}/{guest_id}.jpg`, batas 500 KB, hanya
  `image/jpeg`/`image/webp`. Dibaca lewat signed URL 300 detik.
- **Storage privat `guest-signatures`**: objek `{property_id}/{reservation_id}.png`, batas 200 KB,
  hanya `image/png`, ditulis lewat RPC `SECURITY DEFINER` untuk alur publik.
- **RLS Storage** memakai folder pertama = `current_property_id()`, sehingga satu properti tidak
  bisa membaca dokumen properti lain.
- Token QR (`signature_token`) bersifat **sekali pakai**: setelah ditandatangani, token dan masa
  berlakunya dikosongkan.

### 2.5 Pengaruh ke Sistem & Laporan

- Reservasi tanpa tanda tangan tidak boleh menjadi `IN_HOUSE` lewat alur normal; ini menjaga bukti
  check-in tetap ada.
- `guests.address` dan `guests.id_number` ikut tercetak di invoice dan ringkasan registrasi.
- Data identitas **tidak pernah** dikirim ke WhatsApp, invoice publik, atau ekspor CSV. Akses foto
  KTP dibatasi petugas dengan izin `fo.actions`/`today`.
- **AI hanya untuk membaca**: salinan foto 1024 px dikirim ke penyedia AI lewat server dan dibuang
  setelah ekstraksi. Tidak ada tabel, bucket, atau log baru; kegagalan AI tidak pernah memblokir
  check-in karena OCR lokal selalu menjadi jalur cadangan.
- Reservasi yang dibuat dari channel manager tetap masuk sebagai `CONFIRMED` dan mengikuti alur
  check-in yang sama.
- Laporan Housekeeping dan Occupancy memakai status reservasi, bukan status tanda tangan; tanda
  tangan adalah kontrol kepatuhan, bukan metrik operasional harian.

### 2.6 Sumber Booking Terstandar (v1.13.2)

**Sumber Booking** menjawab satu pertanyaan: *booking ini masuk lewat pintu mana?* Ia berbeda dari
**Market Segment** (siapa tamunya: corporate, government, VIP, …). Sumber dipakai untuk mengukur
efektivitas channel penjualan; segmen dipakai untuk strategi harga. Keduanya disimpan terpisah di
`reservations.source` dan `reservations.segment`.

**a. Delapan sumber resmi**

| Kunci | Label di layar | Kapan dipakai |
| --- | --- | --- |
| `WALK_IN` | `Walk-In` | Tamu datang langsung ke front desk. **Default** modal reservasi. |
| `PHONE_WA` | `Phone / WA` | Booking lewat telepon atau WhatsApp (menggantikan `DIRECT_WA` v1.0–v1.13.1). |
| `EMAIL` | `Email` | Permintaan booking lewat email. |
| `WEBSITE` | `Direct Website` | Booking engine / form di website hotel. |
| `SOCIAL_MEDIA` | `Social Media` | Instagram, Facebook, TikTok, atau DM sosial. |
| `SALES` | `Sales` | Dibawa tim sales ke perusahaan atau instansi. |
| `TRAVEL_AGENT` | `Travel Agent` | Biro perjalanan / tour leader offline. |
| `OTA` | Nama OTA, misal `Tiket.com`, `Traveloka` | Channel online. Bila nama OTA kosong, label jatuh ke `OTA`. |

**b. Satu sumber kebenaran di kode**

`src/lib/booking-sources.ts` menyimpan daftar di atas (`BOOKING_SOURCES`, `ALL_BOOKING_SOURCES`,
`DEFAULT_BOOKING_SOURCE`, `OTA_PRESETS`) beserta:

- `formatBookingSource(source, otaName)` — satu-satunya fungsi yang boleh mengubah
  `reservations.source` menjadi teks. Untuk `OTA` ia mengembalikan `otaName` bila ada; nilai tak
  dikenal dari build lama tetap dirapikan menjadi Title Case, jadi kunci mentah tidak pernah bocor.
- `isBookingSource(value)` — guard untuk server action, sehingga nilai aneh dari form jatuh ke
  `WALK_IN`, bukan error.

**c. Alur UX**

1. **Modal Reservasi Baru** — field **Sumber Booking** (dropdown 8 opsi) berada tepat di bawah
   **Segmen Pasar** dan default `Walk-In`. Memilih `OTA` memunculkan field **Nama OTA** (dengan
   saran `Tiket.com`, `Traveloka`, `Agoda`, `Booking.com`, `Airbnb`, `Expedia`, `Trip.com`,
   `Pegipegi`) dan otomatis memindahkan Segmen ke `OTA`; segmen tetap bisa diubah manual, dan
   memilih sumber lain mengosongkan nama OTA.
2. **Edit Reservasi** — field yang sama muncul dengan nilai tersimpan, ikut terkirim ke
   `updateReservation`, dan perubahan `source` / `ota_name` tercatat di `reservation_change_logs`.
3. **Today & detail reservasi** — badge sumber pada kartu arrival memakai label bersih
   (`Walk-In`, `Phone / WA`, `Direct Website`, `Sales`, `Travel Agent`, atau nama OTA). Tag
   hardcoded `Walk-in Lobby` / `WALK-IN` sudah dihapus. Legenda channel di header Today kini
   menghitung tiga sumber terbanyak dari data hari itu.
4. **Dokumen tamu** — Registration Card, Konfirmasi Reservasi, dan detail folio memakai label yang
   sama lewat `formatBookingSource`.
5. **Reports → Komposisi Sumber Tamu** — baris dikelompokkan per label: OTA dipecah per nama
   channel, sumber lain per label. Kolomnya **Sumber Booking • Reservasi • Room nights • Revenue**,
   diurutkan dari revenue terbesar.

**d. Relasi data & migrasi**

- `supabase/migrations/0022_booking_sources.sql` mengubah kolom `reservations.source` dari
  enum `public.booking_source` menjadi `text` dengan constraint `reservations_source_check`
  berisi 8 nilai di atas. Nilai lama `DIRECT_WA` dinormalkan menjadi `PHONE_WA`, sehingga baris
  `WALK_IN` dan `OTA` yang sudah ada tetap valid.
- Migrasi bersifat **idempoten**: constraint lama dihapus lebih dulu, konversi tipe hanya jalan bila
  kolomnya masih enum, dan pemasangan constraint dilewati (dengan `raise notice`) bila masih ada
  nilai sumber tak dikenal — pola aman yang sama dengan migrasi `0021`.
- Enum `public.booking_source` tidak dihapus; label barunya ditambahkan (`add value if not exists`)
  agar klien lama yang masih memakai tipe tersebut tidak rusak. Migrasi ditutup
  `notify pgrst, 'reload schema';`.
- Kolom `ota_name` tetap jadi tempat nama channel. `ota_name` hanya disimpan saat sumber `OTA` dan
  dikosongkan untuk sumber lain, aturan yang sama dengan v1.13.0 sehingga kerahasiaan tarif OTA
  (`src/lib/ota.ts`) tidak berubah.

**e. Pengaruh ke Sistem & Laporan**

- **Tidak ada** perubahan pada perhitungan tarif, service charge, PB1, folio, shift, Night Audit,
  `run_night_audit()`, atau kerahasiaan tarif OTA v1.13.0.
- Channel manager (`cm_ingest_booking()`) tetap menulis `source = 'OTA'` dengan `ota_name` dari
  payload, jadi booking OTA hasil webhook langsung punya label yang benar.
- **Demo Mode** tetap read-only; dataset seed kini memakai kedelapan sumber, termasuk satu booking
  `Travel Agent` dan satu `Direct Website`, supaya laporan bisa dicoba tanpa Supabase.

---

### 2.7 Tamu Repeater: Pakai Ulang TTD Tersimpan (v1.14.0)

Tamu yang pernah menginap sudah menandatangani registration card. Sejak v1.14.0 front office tidak
meminta tanda tangan kedua kali.

**Alur UX**

1. FO menekan **Check-In** seperti biasa. Modal **Tanda Tangan Check-In** memanggil
   `get_guest_latest_signature(guest_id)`.
2. Bila ada tanda tangan tersimpan, kartu **Gunakan TTD Tersimpan (Tamu Repeater)** muncul **di atas**
   tab `TTD di Layar Ini` dan `Scan QR di HP Tamu`, lengkap dengan tanggal tanda tangan aslinya.
3. FO **wajib** mencentang *"Saya sudah verifikasi KTP/ID fisik — tamu yang hadir benar [Nama Tamu]."*
   Tombol **Setuju & Check-In (Pakai TTD Tersimpan)** tetap disabled sampai centang diberikan.
4. Menekan tombol itu menjalankan `reuseCheckInSignature()`: `signature_path` lama **disalin** ke
   reservasi baru (tidak ada upload PNG kedua ke bucket `guest-signatures`), `signed_at` diisi,
   `signature_reused_from` menunjuk reservasi sumber, `signature_verified_by` menyimpan staf yang
   memverifikasi, token QR dibersihkan, lalu check-in difinalisasi seperti biasa.
5. Bila yang datang adalah **kolega/perwakilan**, FO cukup **mengabaikan** kartu repeater dan memakai
   `TTD di Layar Ini` atau `Scan QR di HP Tamu`. Tanda tangan baru hanya menempel di reservasi ini dan
   **tidak menimpa** tanda tangan tamu di reservasi lama.
6. Folio menampilkan badge **TTD Reuse** di samping **TTD Tamu ✓** agar audit mudah dibaca.

**Aturan data**

| Kolom | Arti |
| --- | --- |
| `signature_path` | Path PNG di bucket privat `guest-signatures`. Untuk tamu repeater, nilainya sama dengan reservasi sumber. |
| `signature_reused_from` | `UUID` reservasi sumber tanda tangan; `NULL` = tanda tangan baru. |
| `signature_verified_by` | `UUID` staf yang memverifikasi KTP/ID fisik sebelum memakai TTD tersimpan. |

`get_guest_latest_signature()` adalah `security definer` dengan `search_path = public`, dibatasi
`current_property_id()`, dan hanya memberi hasil untuk pemegang izin `fo.actions` atau `today`.

---

### 2.8 Scan KTP/Paspor AI + Fallback OCR Lokal (v1.14.1)

**Mengapa ada dua mesin.** OCR lokal (`tesseract.js`) selalu benar secara privasi tetapi lambat di
ponsel kelas bawah dan tidak bisa menebak title atau membaca paspor asing. Model vision jauh lebih
cepat dan paham konteks dokumen, tetapi model `:free` bisa penuh atau mati kapan saja. Karena itu AI
menjadi **jalur utama** dan OCR lokal tetap menjadi **jalur cadangan permanen** — satu tombol, dua
mesin, tanpa petugas harus memilih.

**a. Alur lengkap satu kali tekan `Scan KTP`**

1. Foto dari kamera/galeri dikompresi seperti biasa (maks. 1000 px, JPEG 70%) untuk pratinjau dan
   upload Storage nanti.
2. Untuk AI, dibuat **salinan kedua** di `<canvas>` offscreen: maks. **1024 px**, JPEG **0.75**
   (`compressForAiScan()`) — sekitar 100–180 KB, aman untuk Wi-Fi lobi yang lemah.
3. Status berubah menjadi *"Memindai KTP…"* dan browser memanggil `POST /api/ocr/ktp` dengan body
   `{ imageDataUrl }`.
4. Route memeriksa **sesi pengguna** dulu (`getViewer()`); tanpa sesi (termasuk **Demo Mode**) jawabannya
   `401 { ok: false, fallback: true, reason: "UNAUTHENTICATED" }`.
5. Bila `OPENROUTER_API_KEY` kosong, route menjawab **HTTP 200** `{ ok: false, fallback: true,
   reason: "NO_API_KEY" }`. Ini **bukan error**: tidak ada toast, tidak ada modal, petugas tidak
   terganggu.
6. Bila key ada, server mencoba antrean model secara berurutan. Model pertama yang mengembalikan JSON
   valid dan berisi minimal nama atau nomor dokumen langsung dipakai.
7. `ok: true` → modal mengisi **Title** (hanya jika model mendeteksi), **Kewarganegaraan**,
   **Nama Lengkap**, dan **No. KTP / Paspor**, dengan catatan *"Dipindai via AI — periksa & koreksi
   sebelum menyimpan."*
8. `fallback: true`, `401`, timeout, atau jaringan putus → **OCR lokal langsung berjalan** tanpa
   interupsi, lalu catatan berubah menjadi *"Dipindai via OCR lokal — periksa & koreksi sebelum
   menyimpan."* Alamat (jalan, RT/RW, kel/desa, kecamatan) tetap hanya datang dari OCR lokal.

**b. Antrean model `:free`**

| Urutan | Model default | Catatan |
| --- | --- | --- |
| 1 | `google/gemma-3-27b-it:free` | Kualitas baca teks dokumen paling stabil. |
| 2 | `qwen/qwen2.5-vl-72b-instruct:free` | Vision 72B, kuat untuk teks kecil & miring. |
| 3 | `meta-llama/llama-3.2-11b-vision-instruct:free` | Ringan, cepat, cadangan terakhir yang spesifik. |
| 4 | `openrouter/free` | Router otomatis OpenRouter untuk model gratis yang sedang tersedia. |

Antrean dapat diubah **tanpa redeploy** lewat env `OPENROUTER_KTP_MODELS` (dipisah koma), misalnya:

```bash
OPENROUTER_KTP_MODELS=google/gemma-3-27b-it:free,qwen/qwen2.5-vl-72b-instruct:free
```

Nilai kosong berarti daftar default di atas dipakai. Duplikat dibuang, urutan dipertahankan.

**c. Anggaran waktu & penanganan kegagalan**

| Aturan | Nilai |
| --- | --- |
| Timeout per model (`AbortController`) | **7 detik** |
| Anggaran total satu request | **20 detik** (sisa waktu dipakai `min(7 s, sisa)`) |
| Berhenti mencoba bila sisa < 1,2 detik | Ya — lebih baik jatuh ke OCR lokal daripada menembus limit Vercel |
| `429`, `5xx`, model tidak tersedia | Langsung lanjut ke model berikutnya |
| Timeout / abort | Langsung lanjut ke model berikutnya |
| JSON tidak terbaca / tanpa nama & nomor | Langsung lanjut ke model berikutnya |
| Semua model gagal | `{ ok: false, fallback: true, reason: "ALL_MODELS_FAILED" }` (HTTP 200) |

`maxDuration = 30` pada route hanya mendokumentasikan plafon; anggaran nyata tetap 20 detik sehingga
aman di paket **Vercel Hobby**.

**d. Prompt & sanitasi**

Model diminta menjawab **JSON ketat tanpa markdown** dengan empat kunci:

| Kunci | Isi | Normalisasi di server |
| --- | --- | --- |
| `nik` | NIK 16 digit (KTP) atau nomor paspor | spasi/titik dibuang, huruf besar; hanya `^[0-9]{16}$` atau `^[A-Z0-9]{5,20}$` diterima, selain itu `""` |
| `full_name` | Nama bersih Title Case | label `Nama:`/`Name:` dibuang, karakter aneh dibuang, di-Title-Case bila model menjawab KAPITAL semua |
| `nationality` | `INA` atau kode negara 3 huruf | `toNationalityCode()`, default `INA` |
| `title` | `Mr.` / `Mrs.` / `""` | `LAKI-LAKI`/`M` → `Mr.`, `PEREMPUAN`/`F` → `Mrs.`, `Ms.` → `Mrs.`, lainnya `""` |

Sebelum parsing, pagar markdown (```) dan kalimat pembuka model dibuang, lalu objek `{…}` pertama
diambil dan di-`JSON.parse` di dalam `try`. Semua ini terjadi di server; klien hanya menerima field
yang sudah bersih.

**e. Privasi & data**

- Foto **tidak pernah** disimpan: tidak ada tabel baru, tidak ada bucket baru, tidak ada file
  sementara, dan isi gambar **tidak pernah** masuk ke `console.log`/error log.
- Yang dikirim hanya salinan terkompresi di dalam badan request; setelah ekstraksi selesai, referensi
  gambar dilepas dan browser tetap memegang foto asli hanya di React state sampai form disimpan.
- `OPENROUTER_API_KEY` adalah variabel **server-only** (tanpa prefix `NEXT_PUBLIC_`), sehingga tidak
  pernah ikut ke bundle browser.
- Kunci yang belum diisi bukan kegagalan: aplikasi berjalan penuh dengan OCR lokal seperti v1.8.

**f. Kapan memakai apa (panduan FO)**

| Situasi | Yang terjadi |
| --- | --- |
| KTP Indonesia, jaringan bagus, key terisi | AI mengisi title, nama, kewarganegaraan, NIK dalam beberapa detik. |
| Paspor asing | AI mengisi nomor paspor, kode negara 3 huruf, dan title dari kolom sex. |
| Demo Mode / belum login / key kosong | OCR lokal otomatis; tidak ada pesan error. |
| Semua model gratis penuh (`429`) | OCR lokal otomatis; coba lagi beberapa menit kemudian bila ingin hasil AI. |
| Foto buram / terpotong | Kedua mesin bisa gagal; FO melengkapi manual — foto tetap tersimpan saat form disimpan. |

---

### 2.9 Ketentuan Menginap di Modal TTD & Halaman QR (v1.14.2)

Sebelum v1.14.2 kotak **Ketentuan Singkat** di kartu registrasi hanya berisi tiga baris tetap yang tidak
sama dengan Registration Card. Sejak v1.14.2 kotak itu berganti nama menjadi **Ketentuan Menginap** dan
menampilkan daftar ketentuan properti yang sebenarnya, dalam area yang bisa di-scroll
(`max-h-32 overflow-y-auto`) agar modal check-in tetap ringkas di layar 390–430 px.

- **Modal Tanda Tangan Check-In** (`checkin-signature-modal.tsx`) menerima daftar lewat
  `SignatureSummary.houseRules`. Today mengisinya dari `data.property.house_rules` dan Folio dari
  `folio.property.house_rules`, keduanya lewat `resolveHouseRules()`.
- **Halaman QR publik** (`/sign/[token]`) tidak punya sesi, jadi daftar diambil dari RPC
  `get_signature_request(p_token)` yang kini juga mengembalikan `house_rules`. Halaman merapikannya
  dengan `resolveHouseRules()` sebelum dirender, sehingga `null` tetap menampilkan enam ketentuan bawaan.
- Tamu melihat ketentuan yang sama di HP-nya dan di layar resepsionis, lalu menandatangani; alur
  penyimpanan tanda tangan (bucket `guest-signatures`, TTL token 15 menit, reuse TTD repeater) tidak
  berubah sama sekali.

## 3. Folio Utama & Folio Kedua (Dynamic Folio & Move Charges/Payments)

### 3.1 Arti & Definisi

- **Folio** = kumpulan tagihan (`folio_charges`) dan pembayaran (`payments`) milik satu reservasi.
- **Folio Utama** = nilai tersimpan `folio_window = 'A'`. Biasanya kamar, pajak, dan pembayaran
  utama/sponsor.
- **Folio Kedua** = nilai tersimpan `folio_window = 'B'`. Biasanya add-on pribadi, tamu pendamping,
  atau tagihan yang ditanggung pihak lain.
- **Dynamic folio** = Folio Kedua **dibuat saat dibutuhkan**, bukan selalu tampil.
- **Move** = memindahkan satu baris tagihan atau pembayaran antar folio tanpa mengubah nilai uang.

### 3.2 Kegunaan

- **Split bill tanpa mengubah data historis**: nilai `'A'`/`'B'` di database tidak berubah, hanya
  label UI yang menjadi *Folio Utama* dan *Folio Kedua*.
- **Invoice terpisah**: tamu/korporat bisa menerima invoice hanya untuk Folio Utama, sementara
  add-on pribadi ada di Folio Kedua.
- **Koreksi cepat**: salah menaruh charge atau pembayaran bisa dipindah dengan satu klik sebelum
  check-out.
- **Layar tetap ringkas**: reservasi tanpa Folio Kedua tidak menampilkan tab kosong.

### 3.3 Alur UX

1. Buka `/reservations/[id]`. Bila belum ada baris `'B'`, layar hanya menampilkan **Folio Utama**
   plus tombol **+ Folio Kedua**.
2. Menekan **+ Folio Kedua** membuka tab kedua dan mengaktifkan target *Folio Kedua* di sheet
   **Tambah Tagihan** dan **Catat Bayar**.
3. Setiap baris charge/pembayaran memiliki tombol **↔ Pindah ke Folio Kedua** atau
   **↔ Pindah ke Folio Utama** selama reservasi belum `CHECKED_OUT`.
4. Tab **Folio Kedua** memiliki tombol **×**. Tombol ini hanya aktif bila Folio Kedua kosong
   (0 charge, 0 payment). Bila masih ada isi, tombol dinonaktifkan dengan pesan *"Pindahkan semua
   item ke Folio Utama terlebih dahulu"*.
5. Ringkasan menampilkan **Total Tagihan**, **Total Bayar**, dan **Sisa Tagihan** per folio, lalu
   **Total Sisa = Utama + Kedua**.
6. Invoice memiliki pemilih scope: *Folio Utama*, *Folio Kedua* (hanya muncul bila folio ada), atau
   *Gabungan*.

### 3.4 Relasi Data

```
reservations 1 ──▶ n folio_charges (folio_window 'A'|'B', business_date, is_room_night_charge)
reservations 1 ──▶ n payments      (folio_window 'A'|'B', method, shift_id, business_date)
```

- `folio_window` adalah `TEXT NOT NULL DEFAULT 'A'` dengan `CHECK (folio_window IN ('A','B'))`.
- Index `payments_window_idx (reservation_id, folio_window)` mempercepat ringkasan per folio.
- Pindah folio hanya mengubah kolom `folio_window`. Trigger `enforce_posting_date_lock()` dan
  `enforce_verified_shift_lock()` memberi pengecualian khusus untuk perubahan itu, kecuali:
  - reservasi sudah `CHECKED_OUT`, atau
  - baris pembayaran ber-metode `OTA_COLLECT` (terkunci di Folio Utama).
- Semua nilai uang, tanggal bisnis, kategori, dan deskripsi **tidak berubah** saat move.

### 3.5 Pengaruh ke Sistem & Laporan

- **Check-out lock** memakai `Total Sisa = Sisa Folio Utama + Sisa Folio Kedua`. Bila > 0, check-out
  standar diblokir; hanya **Force Check-Out (Tagihan Gantung)** dengan alasan yang bisa melewati.
- **Invoice/PDF** mengikuti scope yang dipilih; nomor invoice `'B'` memakai sufiks `-B`.
- **Baris void tidak ikut invoice (v1.15.0)**: `invoiceTotals()` di
  `src/app/(app)/reservations/[id]/invoice-sheet.tsx` membuang setiap charge `is_voided = true`
  sebelum menghitung baris, subtotal, service charge, PB1, dan grand total, dan juga tidak
  menghitungnya sebagai malam yang sudah terposting pada pro-forma. Baris **Rebate**
  (`is_rebate = true`) tetap tampil sebagai item negatif karena rebate adalah koreksi komersial yang
  memang harus dibaca tamu. Folio internal tetap menampilkan baris void dengan garis coret + badge
  **VOID** supaya salah posting di hari yang sama tetap terlacak auditor.
- **Night Audit** dan laporan revenue membaca `folio_charges` tanpa peduli folio, jadi pemisahan
  folio tidak mengubah total pendapatan properti.
- **Audit** mencatat aktor dan waktu pada baris yang dipindah; perubahan lain pada baris terkunci
  tetap ditolak dengan `POSTING_DATE_LOCKED`.

### 3.6 Alur UX Check-Out → Otomatis ke Departures + Toast Folio (v1.10.2)

1. Kasir menekan **Check-out** dari tiga titik masuk: kartu **Departures**, kartu **In-House**
   (tombol ini hanya muncul bila folio sudah lunas dan meminta konfirmasi karena tamu pulang lebih
   awal), atau tombol **Check-out Tamu** / **Posting 1 Malam & Check-Out** di Folio.
2. Check-out berhasil dari Folio → aplikasi langsung berpindah ke Today → Departures:
   `/dashboard?tab=departures&checkedOutId=<id>&checkedOutRoom=<nomor kamar>`.
3. Check-out berhasil dari Today → tab aktif otomatis berpindah ke **Departures** dan daftar dimuat
   ulang. Bila kasir sudah berada di **Departures**, tab tidak berubah dan daftar tetap disegarkan.
4. Toast sukses tampil ±7 detik: `Kamar 103 berhasil Check-Out` (memakai nama tamu bila nomor kamar
   tidak tersedia), dengan tombol **Buka Folio / Invoice** menuju `/reservations/<id>` agar kasir
   bisa langsung mencetak invoice atau mengirim struk WhatsApp saat tamu memintanya.
5. `checkedOutId` / `checkedOutRoom` dibaca sekali lalu dibersihkan dengan `router.replace`, jadi
   refresh halaman tidak memutar ulang toast.
6. Deep link `tab=arrivals|inHouse|departures|dirty` mengaktifkan tab yang sama di mobile
   (`< 1024px`) dan desktop (`>= 1024px`), karena kedua layout membaca satu state `filter`.

### 3.7 Dua Dokumen Cetak: Folio Print Bill vs Guest Registration Card (v1.10.3)

Folio punya dua dokumen cetak dengan fungsi hukum dan fungsi finansial yang berbeda. Keduanya
sengaja dipisah agar invoice tidak pernah membawa gambar tanda tangan digital.

| Aspek | **Folio Print Bill / Invoice** | **Guest Registration Card** |
| --- | --- | --- |
| Tujuan | Dokumen finansial: tagihan, pajak, pembayaran, sisa tagihan | Dokumen legal registrasi tamu: identitas, detail menginap, ketentuan |
| Tanda tangan | Blok **manual (tinta basah)**: kolom *Tamu / Guest* (nama tamu tercetak) dan *Kasir / Front Office* | **TTD digital check-in** milik tamu (bila sudah ada) + kolom kosong *Front Office* |
| Nomor dokumen | `INV-[kode]-A` / `-B` / `-ALL`, `KWT-[kode]-NNN` untuk kwitansi | Booking code sebagai identitas dokumen |
| Tombol | **Cetak / PDF Invoice** di header Folio | **Cetak Reg. Card** di header Folio, tepat di samping tombol invoice |
| Data `signature_path` | **Tidak pernah** dirender, tidak diambil dari storage | Dibuka lewat signed URL 5 menit saat sheet dibuka |

Alur UX:

1. Kasir membuka `/reservations/[id]`, lalu memilih **Cetak / PDF Invoice** (finansial) atau
   **Cetak Reg. Card** (registrasi).
2. **Cetak Reg. Card** membuka `RegistrationCardSheet` berisi pratinjau A4/A5: header properti +
   judul **GUEST REGISTRATION CARD** + booking code, **Data Tamu** (nama, No. KTP/Passport,
   telepon, email, alamat lengkap), **Detail Menginap** (kamar & kategori, check-in/check-out,
   malam, dewasa/anak, rate plan, meal plan, market segment, room rate), **KETENTUAN MENGINAP
   (HOUSE RULES)** yang diambil dari `resolveHouseRules(property.house_rules)` — lihat §6.16 —
   dan blok tanda tangan.
3. Tombol **Cetak Registration Card** memanggil `window.print()`. Print CSS hanya menampilkan
   `#registration-card-print`, sehingga tidak ada chrome aplikasi yang ikut tercetak.
4. Bila `reservations.signature_path` ada, blok *Tamu / Guest* menampilkan gambar tanda tangan
   digital plus timestamp `signed_at`. Bila belum ada (mis. reservasi masih `CONFIRMED`), blok
   tetap dicetak sebagai garis tanda tangan kosong untuk diisi tinta basah di front desk.
5. Folio Print Bill menyimpan tanda tangan tamu hanya sebagai **blok manual**: tidak ada `<img>`
   tanda tangan digital di dokumen finansial. Tanda tangan digital tetap dapat dilihat staf lewat
   **Profil Tamu → Lihat TTD** dan lewat Registration Card.

> Catatan: `signature_path` tetap satu-satunya sumber kebenaran tanda tangan. v1.10.3 hanya
> mengubah **di dokumen mana** gambar itu boleh muncul, bukan cara penyimpanannya.

---

### 3.8 Void & Rebate Tagihan Folio (v1.14.0)

Dua koreksi standar hospitality, dengan aturan berbeda sesuai tanggal buku:

| Aksi | Kapan muncul | Efek | Izin |
| --- | --- | --- | --- |
| **Void** | Tagihan aktif yang `business_date`-nya **= `current_business_date`** | `is_voided = true`, `voided_at`, `voided_by`, `void_reason`. Baris **tidak dihapus**, dicoret di layar dengan badge `VOID` + tooltip alasan, dan **tidak dihitung** di saldo/total folio. | `finance.verify` atau Owner (`settings.manage`) |
| **Rebate** | Tagihan aktif mana pun (terutama yang tanggal bukunya sudah ditutup Night Audit), atau untuk potongan sebagian | Baris **negatif** baru di `folio_charges` dengan `is_rebate = true`, `rebate_of_charge_id`, `business_date = current_business_date`, `tax_amount` negatif proporsional, deskripsi `Rebate: <deskripsi asli> — <alasan>`. Tampil merah dengan badge `REBATE`. | `finance.verify` atau Owner (`settings.manage`) |

**Alur UX**

1. Di tab **Folio**, setiap tagihan aktif menampilkan tombol **Void** (hari ini) dan **Rebate**.
2. **Void** membuka modal ringkas: ringkasan tagihan + **Alasan Void (wajib)**. Server menolak alasan
   kosong (`REASON_REQUIRED`), tagihan yang sudah di-void (`ALREADY_VOIDED`), dan tagihan dari tanggal
   buku lama (`POSTING_DATE_LOCKED_USE_REBATE`).
3. **Rebate** membuka modal dengan **Nominal Rebate (Rp)** yang otomatis terisi penuh namun bisa
   diedit untuk potongan sebagian, plus **Alasan Rebate (wajib)**. Server menolak nominal `<= 0`
   (`INVALID_REBATE_AMOUNT`) dan nominal di atas sisa yang bisa direbate
   (`REBATE_EXCEEDS_REMAINING`).
4. Saldo folio, syarat check-out, laporan **Revenue**, dan laporan **Tax** otomatis mengikuti: baris
   void diabaikan, baris rebate mengurangi.

**Mengapa tidak menghapus tagihan?** Jejak audit. Setiap koreksi menyimpan aktor, waktu, dan alasan,
sehingga rekonsiliasi shift dan pemeriksaan pajak tetap bisa dipertanggungjawabkan.

---

## 4. Shift Kasir & Rekonsiliasi Transparan

### 4.1 Arti & Definisi

- **Shift kasir** = satu periode kasir bertanggung jawab atas uang tunai di drawer. Status:
  `OPEN` → `PENDING_VERIFICATION` → `VERIFIED`.
- **Petty cash float** = modal awal di laci yang **tinggal di laci**, bukan setoran.
- **Cash sales** = total pembayaran `CASH` yang masuk selama shift.
- **Expected drawer total** = `cash_float + cash sales` (referensi sistem).
- **Cash drop / setoran** = uang fisik yang dimasukkan ke amplop untuk Finance.
- **Variance** = `actual_cash − expected_cash`. Positif = lebih, negatif = kurang.
- **Rekonsiliasi transparan (v1.9.2)** = angka referensi sistem ditampilkan **sebelum** kasir
  menghitung, bukan disembunyikan (blind count sudah digantikan).

### 4.2 Kegunaan

- **Kasir tahu target**: kasir melihat modal, penjualan tunai, dan target setoran secara langsung.
- **Finance bisa memverifikasi**: selisih tidak bisa "dihilangkan" tanpa jejak; catatan wajib.
- **Non-cash tetap terpantau**: QRIS, Transfer, dan EDC dihitung per shift walau tidak masuk laci.
- **Hitung per pecahan** mengurangi salah hitung manual.
- **Bukti setoran**: ringkasan shift dapat disalin ke WhatsApp untuk handover.
- **Bukti audit pendapatan (v1.10.5)**: **Cashier Shift Report — Income Audit** menampilkan seluruh
  transaksi shift, dapat dicetak (A4/A5) dan diekspor ke CSV/Excel untuk arsip Finance.

### 4.3 Alur UX

1. **Buka Shift** dari header atau `/finance`: isi `opening_cash` (petty cash float) dan tipe shift
   (`MORNING`/`AFTERNOON`/`NIGHT`/`LONG_SHIFT`).
2. Selama shift, setiap pembayaran `CASH`/`QRIS`/`TRANSFER`/`EDC` yang dicatat dari folio otomatis
   terhubung ke `shift_id` aktif.
3. Tombol **Shift Summary** di header membuka sheet rekonsiliasi:
   - Uang fisik di laci
   - Tinggal di laci (modal)
   - Masuk amplop setoran
4. Kasir dapat memakai **Hitung per Pecahan**; hasilnya tercermin ke total.
   Sebelum menutup, tombol **Lihat Rincian Transaksi / Report Shift** membuka laporan shift lengkap
   (semua transaksi shift aktif) yang bisa dicek, dicetak, atau diekspor ke CSV/Excel.
5. **Tutup Shift & Setor ke Finance**: sistem menyimpan `actual_cash`, `expected_cash`,
   `variance`, `cash_drop`, `denominations`, dan catatan. Status menjadi
   `PENDING_VERIFICATION`.
6. Finance membuka `/finance` → **Verifikasi**: memeriksa selisih, menulis catatan audit, lalu
   status menjadi `VERIFIED`.
7. Setiap kartu shift `PENDING_VERIFICATION` dan `VERIFIED` punya tombol **Report Shift** (ikon
   kwitansi juga membuka laporan yang sama) untuk review Income Audit, cetak, dan ekspor CSV.

### 4.4 Relasi Data

```
shifts (opened_by, opened_at, closed_at, opening_cash, cash_float, cash_drop,
        expected_cash, actual_cash, variance, expected_qris, expected_transfer,
        expected_edc, denominations, status, verified_by, verified_at, audit_notes,
        shift_type, business_date)
   │ 1..n
   ▼
payments (shift_id, method, amount, business_date, folio_window)
```

- Hanya boleh ada **satu shift `OPEN` per properti**, dijaga unique partial index.
- `expected_cash = cash_float + Σ payments(CASH) pada shift tersebut`.
- `payments.shift_id` dan `payments.business_date` menjadi dasar lock verified-shift: pembayaran
  pada shift `VERIFIED` tidak dapat diubah atau dipindah kecuali hanya `folio_window` (dan bukan
  `OTA_COLLECT`).

### 4.5 Pengaruh ke Sistem & Laporan

- **Folio** hanya boleh mencatat pembayaran bila ada shift aktif atau kebijakan properti
  mengizinkannya; pembayaran tetap tercatat walau shift sudah ditutup, tetapi terikat pada
  `shift_id` yang sesuai.
- **Finance** menampilkan riwayat shift, variance, dan status verifikasi.
- **Laporan Revenue** menampilkan tabel **Shift handover history** (opened, closed, expected,
  actual, variance, status).
- **Night Audit** menyimpan `cashier_summary` per metode pembayaran untuk hari bisnis tersebut.
- **Posting Date Lock** melindungi baris pembayaran yang sudah masuk shift terverifikasi.
- **Report Shift (v1.10.5)** adalah proyeksi baca-saja dari `shifts` + `payments`; laporan tidak
  menulis apa pun, sehingga tutup shift, verifikasi, dan lock tidak berubah.

---

### 4.6 Cashier Shift Report — Income Audit (Print & CSV/Excel, v1.10.5)

**Arti & Definisi**

- **Cashier Shift Report** = dokumen baca-saja per shift yang dipakai Income Audit / Supervisor
  untuk mencocokkan uang laci, rekap metode pembayaran, dan seluruh transaksi shift.
- **`ShiftReport`** = objek data dari `getShiftReport(shiftId)` (`src/lib/data.ts`) berisi metadata
  shift, rekonsiliasi kas, rekap metode, dan daftar transaksi.
- **Rekap metode** selalu menampilkan `CASH`, `QRIS`, `TRANSFER`, dan `EDC`; metode lain yang dipakai
  pada shift tersebut (mis. `DEPOSIT`, `OTA_COLLECT`) ikut ditambahkan.

**Kegunaan**

- **Kasir** memeriksa seluruh transaksi shift aktif sebelum menekan **Tutup Shift** — tidak ada
  kejutan pada angka sistem.
- **Income Audit / Supervisor** punya satu dokumen untuk review, cetak/PDF, dan arsip CSV/Excel pada
  shift `PENDING_VERIFICATION` maupun `VERIFIED`.
- **Print-ready**: blok tanda tangan manual **Kasir / Front Office** dan
  **Income Audit / Supervisor** tercetak bersama laporan.

**Alur UX**

1. **Dari Tutup Shift**: tombol **Lihat Rincian Transaksi / Report Shift** di sheet tutup shift
   membuka `ShiftReportSheet` untuk shift aktif.
2. **Dari `/finance`**: tombol **Report Shift** (atau ikon kwitansi) pada kartu shift
   `PENDING_VERIFICATION` / `VERIFIED` membuka sheet yang sama.
3. Sheet menampilkan: header properti + **CASHIER SHIFT REPORT — INCOME AUDIT** + metadata shift dan
   status; **Ringkasan Rekonsiliasi Kas Tunai**; **Rekap per Metode Pembayaran**;
   **Tabel Rincian Transaksi Shift Ini** (Jam, Kode Booking & Kamar, Tamu, Metode,
   Referensi/Catatan, Nominal) dengan empty state bila 0 transaksi; dan blok tanda tangan.
4. **Cetak / Simpan PDF** memanggil `window.print()`; `@media print` di `src/app/globals.css`
   hanya menampilkan `#shift-report-print`, sehingga laporan tercetak bersih di A4/A5.
5. **Export CSV / Excel** mengunduh `shift-report-<business_date>-<kasir>.csv` dengan **UTF-8 BOM**
   (`\uFEFF`) agar Excel membaca karakter Indonesia dan nominal dengan benar. Isi berkas: header
   ringkasan shift, rekonsiliasi kas, rekap metode, tabel transaksi, dan baris tanda tangan.

**Relasi Data**

```
shifts (metadata + snapshot rekonsiliasi)
   │ 1..n  payments.shift_id
   ▼
reservations ──▶ guests (nama tamu) / rooms (nomor kamar)
```

- Shift tertutup memakai `expected_cash` yang tersimpan saat tutup shift, sehingga laporan cocok
  dengan angka yang diverifikasi Finance. Shift `OPEN` menghitung pemasukan tunai dari pembayaran
  `CASH` pada shift tersebut.
- `target_deposit` = `cash_drop` untuk shift tertutup, dan = pemasukan tunai sistem untuk shift aktif.

**Pengaruh ke Sistem & Laporan**

- **Tidak menulis data**: `getShiftReportAction` hanya membaca; tutup shift, verifikasi, posting date
  lock, dan Night Audit tidak berubah.
- **Izin**: sistem owner, `fo.actions`, atau modul `finance` (demo mode diizinkan). Tanpa izin, sheet
  menampilkan pesan izin/shift tidak ditemukan.
- **Tidak ada migrasi**: laporan adalah proyeksi `shifts` + `payments`.

---

## 5. Night Audit & Posting Date Lock

### 5.1 Arti & Definisi

- **Night Audit** = proses menutup satu **hari bisnis** hotel: memposting kamar malam ini, menandai
  no-show, menghitung KPI, lalu memajukan tanggal bisnis.
- **Business date** = tanggal operasional hotel (`properties.current_business_date`), bukan tanggal
  jam dinding server.
- **Posting date lock** = aturan yang menolak penulisan/perubahan baris keuangan yang tanggal
  bisnisnya sudah lewat atau berada di shift `VERIFIED`.
- **Revenue split (v1.3)** = pemisahan pendapatan paket menjadi **kamar Nett** dan **sarapan Nett**,
  bukan penambahan.

### 5.2 Kegunaan

- **Satu sumber kebenaran tanggal**: laporan harian, shift, dan posting tidak bergantung pada jam
  server atau zona waktu browser.
- **Tidak ada backdating**: setelah hari ditutup, baris lama terkunci. Koreksi harus lewat prosedur
  baru yang tercatat.
- **Pendapatan sarapan terpisah**: manajemen bisa melihat kontribusi breakfast tanpa mengubah total
  tagihan tamu.
- **Checklist sebelum tutup hari**: booking menggantung, no-show, tarif nol, dan kamar belum
  ditentukan terlihat sebelum audit dijalankan.
- **KPI konsisten**: occupancy, ARR, RevPAR, dan revenue Nett dihitung dari snapshot yang sama.

### 5.3 Alur UX

1. Buka `/finance` → tab **Night Audit**.
2. **Pre-Audit Checklist** menampilkan:
   - **Pending Check-Out** (in-house yang seharusnya keluar)
   - **Pending Arrival** (confirmed yang belum check-in)
   - **Zero Rate** (reservasi dengan tarif 0)
   - **Unassigned** (reservasi tanpa kamar)
3. Petugas menyelesaikan item checklist (check-in, check-out, atau perbaikan tarif) lebih dulu.
4. Tekan **Jalankan Night Audit / Tutup Hari** (butuh izin `night_audit`).
5. RPC `run_night_audit()` berjalan atomik:
   - memposting `folio_charges` kamar per malam untuk tanggal bisnis,
   - menandai no-show,
   - menghitung `night_audits` (rooms posted, occupancy, revenue Nett, ARR, RevPAR,
     `cashier_summary`),
   - memajukan `current_business_date` sebesar 1 hari.
6. Setelah selesai, tombol komentar dan salin ringkasan WhatsApp tersedia; export PDF memakai
   **Print → Save as PDF**.

### 5.4 Relasi Data

```
properties.current_business_date
      │
      ├──▶ folio_charges.business_date
      ├──▶ payments.business_date
      ├──▶ shifts.business_date
      └──▶ night_audits.business_date (unique per properti)

reservations (check_in, check_out, nights, room_rate, total_amount,
              breakfast_allocation, status)
      │
      ▼
night_audits (rooms_posted, no_shows_marked, total_available_rooms,
              occupied_rooms, occupancy_rate, room_revenue_nett,
              breakfast_revenue_nett, arr, revpar, cashier_summary)
```

- Trigger `enforce_posting_date_lock()` terpasang pada `folio_charges` dan `payments`.
- Trigger `enforce_verified_shift_lock()` hanya pada `payments`.
- Trigger `protect_business_date()` memastikan hanya `run_night_audit()` yang boleh memajukan
  `current_business_date`.
- Unique partial index `(reservation_id, business_date) WHERE is_room_night_charge = TRUE`
  mencegah satu malam diposting dua kali.

### 5.5 Pengaruh ke Sistem & Laporan

- **Folio**: biaya kamar muncul per malam setelah audit. Sebelum audit, invoice memakai baris
  **pro-forma** untuk malam yang belum diposting.
- **Check-out**: bila semua malam sudah diposting, tarif tidak bisa diubah lagi.
- **Laporan**: semua modul memakai rentang tanggal bisnis untuk charges/payments, sehingga angka
  harian cocok dengan `night_audits`.
- **Revenue split**: `room_revenue_nett + breakfast_revenue_nett` berasal dari `total_amount`
  reservasi yang menginap, dan alokasi sarapan dibatasi agar tidak melebihi total paket.
- **Keamanan data**: baris lama tidak bisa dihapus atau diubah untuk "merapikan" laporan; koreksi
  harus berupa entri baru yang tercatat aktor dan alasannya.

### 5.6 Mode Night Audit: Manual vs Otomatis (v1.13.1)

Setiap properti sekarang punya satu kolom kebijakan, `properties.night_audit_mode`
(**`MANUAL`** default, atau **`AUTO`**), yang dipilih saat onboarding / "+ Tambah Hotel Partner" dan
bisa diubah Owner di **Settings → Profil properti**.

| Aspek | `MANUAL` (default, perilaku v1.0–v1.13.0) | `AUTO` (v1.13.1) |
| --- | --- | --- |
| Siapa yang menutup buku | Staf dengan izin `night_audit` menekan **Jalankan Night Audit** di `/finance`. | Sistem. Tanggal buku maju sendiri setelah **00:00 lokal** properti. |
| Kapan berjalan | Saat tombol ditekan. | (1) `pg_cron` tiap jam pada menit ke-05, dan (2) **auto-catch-up** saat staf pertama membuka aplikasi (`ensure_auto_night_audit()`). |
| Posting kamar | Satu baris kamar per in-house stay untuk tanggal buku. | Sama — satu baris kamar per in-house stay, tanpa dobel (unique index `is_room_night_charge`). |
| Tamu `CONFIRMED` belum check-in | Ditandai **`NO_SHOW`** pada hari yang ditutup. | **Dibiarkan** `CONFIRMED` agar staf pagi memutuskan check-in atau no-show. |
| Shift kasir masih `OPEN` | Tidak ditutup oleh audit (tetap tugas kasir). | **Tidak ditutup dan tidak memblokir** rollover — shift tetap menunggu serah terima pagi. |
| Label riwayat | `night_audits.run_by_label = 'Manual'` | `night_audits.run_by_label = 'Auto System'` |
| Tanggal buku berhenti di masa depan | — | Hanya berjalan bila `subscription_status` properti `TRIAL`/`ACTIVE`; properti `SUSPENDED` tidak di-rollover. |

Detail teknis yang dijaga:

- **Idempoten & aman konkuren**: `run_auto_night_audit_for_property(p_property_id)` mengambil
  `pg_advisory_xact_lock()` pada hash properti **dan** baris `properties` (`select … for update`),
  sehingga tick cron dan request staf tidak pernah memposting satu malam dua kali.
- **Multi-hari**: selama `current_business_date < (now() at time zone timezone)::date`, fungsi
  mengulang rollover satu hari per iterasi (maksimal 60 hari per panggilan sebagai pengaman).
- **Sumber waktu tunggal**: `v_local_today := (now() at time zone v_prop.timezone)::date`, jadi
  WIB, WITA, dan WIT masing-masing punya tengah malam sendiri.
- **Cron opsional**: blok `pg_cron` dibungkus `exception when others`, sehingga migrasi tetap sukses
  di proyek Supabase yang belum mengaktifkan `pg_cron`; auto-catch-up aplikasi tetap menjadi jaring
  pengaman.
- **Tanpa perubahan rumus**: `run_night_audit()` (manual), `enforce_posting_date_lock()`, dan
  `protect_business_date()` tidak berubah; jalur otomatis memakai `set_config(
  'app.allow_business_date_update', 'true', true)` yang sama seperti audit manual.
- **Indikator di layar**: header tab Night Audit menampilkan badge **`Night Audit: Otomatis (WIB)`**
  atau **`Night Audit: Manual`**, dan riwayat menampilkan aktor **`Auto System`** / **`Manual`**.

### 5.7 Zona Waktu Properti: WIB, WITA, WIT (v1.13.1)

`properties.timezone` default `Asia/Jakarta` dan dibatasi ke tiga zona Indonesia:
`Asia/Jakarta` (**WIB**), `Asia/Makassar` (**WITA**), dan `Asia/Jayapura` (**WIT**). Zona ini
menentukan `current_business_date` saat properti dibuat, jam 00:00 untuk mode `AUTO`, serta semua
stempel tanggal laporan/shift. Zona lama di luar ketiga nilai tersebut tetap dibaca apa adanya
(konstrain hanya dipasang bila seluruh data yang ada sudah sesuai), dan tetap bisa dipilih di
Settings agar menyimpan profil tidak diam-diam mengubah jam hotel.

---

### 5.8 Night Audit & Tarif Rp 0 (v1.14.0)

`run_night_audit()` dan `run_auto_night_audit_for_property()` memposting baris kamar malam dengan
`coalesce(room_rate, 0)`, jadi reservasi **Complimentary / House Use** (segmen dengan
`allow_zero_rate = true`) menutup tanggal buku tanpa error. Kedua RPC mengembalikan
`zero_rate_nights` supaya Finance tahu berapa malam yang ditutup pada Rp 0. Trigger
`enforce_posting_date_lock()` tidak berubah: posting Rp 0 tetap harus memakai tanggal buku berjalan,
dan koreksi tanggal lama tetap lewat **Rebate**.

### 5.9 Posting Tarif per Malam yang Tepat (v1.14.3)

Sebelum v1.14.3 satu malam kamar selalu diposting sebesar **rata-rata** stay:
`room_total / nights` untuk `amount` dan `(service_charge + pb1) / nights` untuk `tax_amount`. Stay
Rp 350.000 + Rp 250.000 (rata-rata Rp 300.000) karena itu muncul sebagai dua malam Rp 300.000, sehingga
laporan harian, ARR/RevPAR per malam, dan pemeriksaan struk tamu tidak pernah cocok.

Aturan baru, dipakai **baik** oleh `run_night_audit()` (manual) **maupun**
`run_auto_night_audit_for_property(uuid)` (AUTO):

1. **Sumber tarif malam** — `public.reservation_night_rate(reservation, business_date)`:
   - cocokkan `reservations.nightly_rates` berdasarkan tanggal ISO `business_date::text`;
   - bila tidak ada, pakai **indeks malam** `(business_date - check_in) + 1` (juga menangani array
     angka biasa tanpa kunci `date`);
   - bila tetap tidak ada (stay tarif datar, atau perpanjangan melewati akhir rincian), fallback ke
     `coalesce(room_rate, round(room_total / greatest(nights, 1), 2))` — persis angka v1.14.2.
   - payload yang tidak valid (bukan array, `rate` bukan angka) **tidak pernah** membuat audit gagal;
     nilainya diabaikan dan fallback dipakai.
2. **Nilai folio malam itu** — `share = tarif_malam / tarif_dasar`, lalu
   `amount = round((room_total / nights) × share, 2)` dan
   `tax_amount = round(((service_charge + pb1) / nights) × share, 2)`. `unit_price` ikut menyimpan
   tarif malam yang sebenarnya. Untuk stay tarif datar `share = 1`, jadi hasilnya identik dengan
   v1.14.2.
3. **Total tetap utuh** — karena `share` bersifat proporsional, jumlah `amount + tax_amount` semua
   malam tetap sama dengan `reservations.total_amount` (EXCLUSIVE: tarif + service charge + PB1;
   INCLUSIVE: tarif sudah termasuk pajak, sehingga satu malam Rp 350.000 tetap berjumlah Rp 350.000).
4. **Rp 0 tetap Rp 0** — malam Complimentary / House Use mendapat `share = 0` sehingga `amount` dan
   `tax_amount` nol, dan tetap dihitung di `zero_rate_nights` seperti v1.14.0.
5. **Laporan tidak berubah rumus** — `room_revenue_nett` (`amount + tax_amount − alokasi sarapan
   harian`), `breakfast_revenue_nett`, `arr`, `revpar`, `occupied_rooms`, dan `occupancy_rate` tetap
   dihitung dengan query yang sama; yang berubah hanya angka per malam yang masuk ke sana.

Contoh (EXCLUSIVE, service charge 5%, PB1 10%, `room_total = 600.000`):

| Malam | `nightly_rates` | `amount` | `tax_amount` | Total malam |
| --- | --- | --- | --- | --- |
| 1 | Rp 350.000 | Rp 350.000 | Rp 54.250 | Rp 404.250 |
| 2 | Rp 250.000 | Rp 250.000 | Rp 38.750 | Rp 288.750 |
| **Jumlah** | **Rp 600.000** | **Rp 600.000** | **Rp 93.000** | **Rp 693.000** = `total_amount` |

Migrasi `0025_nightly_rate_posting.sql` bersifat idempoten: `create or replace` untuk fungsi bantu dan
kedua RPC, lalu ditutup `notify pgrst, 'reload schema'`. Tidak ada perubahan skema, jadi database
v1.14.2 cukup menjalankan migrasi ini.

---

## 4A. SOP Kasir Shift: Mid-Shift Cash Drop, City Ledger, Refund & Close-Shift Checklist (v1.15.0)

### 4A.1 Arti & Definisi

- **Mid-Shift Cash Drop (`Setor Brankas`)** = setoran uang tunai dari laci ke brankas **di tengah
  shift**, tanpa menutup shift. Disimpan di `public.shift_cash_drops` (`amount`, `envelope_number`,
  `witness_name`, `notes`, `dropped_by`, `shift_id`).
- **Modal Awal / Cash Float (`cash_float_retained`)** = uang yang **tetap tinggal di laci** untuk shift
  berikutnya. Bukan setoran.
- **Uang Setoran / Remittance (`remittance_amount`)** = `uang fisik − modal awal yang ditinggal`, masuk
  amplop tersegel dan diserahkan ke Finance.
- **City Ledger (`CITY_LEDGER`)** = pembayaran yang ditagihkan ke perusahaan / corporate / OTA (AR),
  tidak menambah uang laci dan tidak dihitung sebagai kas masuk tunai.
- **Refund (`payments.is_refund = true`)** = uang kembali ke tamu (deposit / kelebihan bayar). Refund
  tunai mengurangi ekspektasi kas laci dan ekspektasi setoran.
- **Ekspektasi Tunai di Laci** = `cash_float_retained acuan + Tunai Masuk − Refund Tunai − Mid-Shift Drop`.
- **Ekspektasi Uang Setoran** = `Tunai Masuk − Refund Tunai − Mid-Shift Drop`.
- **Variance (`variance_amount`)** = `uang fisik − ekspektasi tunai di laci`. Positif = **Over**,
  negatif = **Short**. Setiap nilai ≠ 0 wajib punya `variance_note`.
- **Checklist SOP Tutup Shift** = lima poin (`closing_checklist`) yang semuanya wajib dicentang.

### 4A.2 Kegunaan

- **Uang laci tidak menumpuk**: drop tengah shift mengurangi risiko kehilangan uang tunai pada shift
  panjang atau jam ramai.
- **Amplop bisa dilacak**: nomor amplop + nama saksi membuat setoran dapat dicocokkan Finance.
- **City Ledger tidak mengacaukan laci**: tagihan korporat dicatat sebagai AR, bukan kas.
- **Refund transparan**: uang keluar tercatat terpisah (`is_refund`), bukan pembayaran negatif.
- **Modal vs setoran jelas**: kasir tahu berapa yang ditinggal dan berapa yang disetor.
- **Selisih tidak bisa dihapus**: over/short tanpa alasan tertulis ditolak server.
- **SOP bisa diaudit**: lima poin checklist tersimpan sebagai JSONB di baris shift.

### 4A.3 Alur UX

1. **Cash Drop** — di panel **Shift Aktif** (`/finance`) ada kartu **Mid-Shift Cash Drop** dengan total
   drop shift berjalan dan tombol **Cash Drop**. Modal kecil berisi `Nominal Drop`, `No. Amplop
   (opsional)`, `Nama Saksi / Supervisor`, `Catatan`, serta ringkasan `Modal Awal (Float)`,
   `Ekspektasi di Laci`, dan riwayat drop. Nominal tidak boleh melebihi ekspektasi kas laci.
2. **City Ledger / Refund** — pada **Catat Pembayaran** di folio, method selector memuat **City
   Ledger**. Checkbox **Catat Refund (uang kembali ke tamu)** membatasi metode ke `CASH`, `TRANSFER`,
   `QRIS`, `EDC` dan mewajibkan **Alasan refund**; baris refund tampil merah dengan tanda minus di
   daftar pembayaran folio.
3. **Tutup Shift** — sheet `Tutup Shift & Serah Terima Kas` menampilkan **Acuan Sistem Shift Ini**
   (Tunai Masuk, Refund Tunai, Mid-Shift Drop, Ekspektasi Tunai di Laci, Ekspektasi Uang Setoran,
   non-cash per metode), lalu:
   - input **Total Uang Fisik di Laci** (manual atau via **Hitung per Pecahan**),
   - input **Modal Awal yang Ditinggal di Laci** (default = modal awal shift),
   - banner **Selisih** + textarea **Alasan Selisih (Over/Short)** yang wajib diisi bila ≠ 0,
   - ringkasan **Uang Fisik → Modal Awal tetap di laci → Uang Setoran (Amplop)**,
   - **Checklist SOP Tutup Shift (5 Poin)**; tombol **Tutup Shift & Setor ke Finance** nonaktif
     sampai total fisik terisi dan kelima poin tercentang.
4. **Laporan** — tombol **Report Shift** (di shift aktif, riwayat, dan sheet close shift) membuka dua
   dokumen: **Cashier Summary** dan **Sales Summary**, masing-masing dapat dicetak (Print / Save as PDF)
   atau diekspor CSV/Excel.
5. **EOD Bundle** — tab **Night Audit** menampilkan kartu **Laporan Gabungan Harian (EOD Bundle)**
   dengan pilihan **Tanggal Buku** dan tombol **Cetak / PDF EOD Bundle**.

### 4A.4 Lima Poin Checklist SOP (wajib semua)

1. Seluruh transaksi tamu pada shift berjalan sudah ter-posting dan sesuai dengan Sales Summary.
2. Mesin EDC sudah di-settlement dan totalnya cocok dengan Cashier Summary.
3. Uang fisik tunai sesuai sistem dan uang modal (cash float) sudah dipisahkan dengan benar.
4. Amplop setoran (remittance envelope) sudah tersegel, ditandatangani, dan dimasukkan ke drop box.
5. Akun kasir siap di-close shift dan logout.

Server (`closeShift` di `src/app/actions/finance.ts`) memeriksa ulang poin-poin ini; payload yang
melewatkan satu poin ditolak dengan pesan *"Checklist SOP belum lengkap …"*.

### 4A.5 Relasi Data

| Data | Tabel / kolom |
| --- | --- |
| Mid-shift drop | `public.shift_cash_drops` (`property_id`, `shift_id`, `amount > 0`, `envelope_number`, `notes`, `dropped_by`, `witness_name`, `created_at`) — RLS `property_id = current_property_id()` |
| Channel pembayaran | `public.payments.method` (`CASH`, `TRANSFER`, `QRIS`, `EDC`, `CITY_LEDGER`, `OTA_COLLECT`, `DEPOSIT`, `DEPOSIT_REFUND`) + check constraint |
| Refund | `public.payments.is_refund boolean not null default false` |
| Atribusi shift | `public.payments.shift_id uuid references public.shifts (id)` |
| Audit tutup shift | `public.shifts.cash_float_retained`, `remittance_amount`, `cash_drop_total`, `variance_amount`, `variance_note`, `closing_checklist jsonb` |
| Ringkasan Night Audit | `night_audits.cashier_summary` kini juga memuat `CITY_LEDGER` dan `REFUND` |

### 4A.6 Pengaruh ke Sistem & Laporan

- **Night Audit tidak berubah rumus**: `run_night_audit()` dan
  `run_auto_night_audit_for_property(uuid)` tetap menulis `cashier_summary`, hanya menambah dua kunci
  baru (`CITY_LEDGER` dana masuk netto, `REFUND` total refund bruto). Histori audit lama tetap terbaca.
- **Manager Flash Report** menampilkan chip `CITY_LEDGER` dan `REFUND` di samping `CASH`, `QRIS`,
  `TRANSFER`, `EDC`.
- **Sales Summary per Shift** menghitung hanya charge `is_voided = false`, dikelompokkan per kategori
  (`ROOM`, `FNB`, `LAUNDRY`, `EXTRA`, …), dengan baris ringkas **Void** dan **Rebate** untuk audit
  internal.
- **Cashier Summary per Shift** menampilkan masuk / refund / netto per metode, cash float, daftar drop,
  setoran, variance + alasan, lalu **tiga blok tanda tangan**: **Diserahkan Oleh — Kasir Shift**,
  **Diperiksa Oleh — Supervisor / Shift Berikutnya**, **Diterima Oleh — Night Audit / Accounting**.
- **EOD Bundle** mengonsolidasikan seluruh shift satu `business_date`: Sales Summary gabungan,
  Cashier Summary gabungan, rekonsiliasi kas harian, dan tabel breakdown per shift; shift yang belum
  dihitung tampil `—` (bukan Rp 0) agar tidak terbaca sebagai selisih nol.
- **Guest Invoice** (perbaikan v1.15.0) menyaring `is_voided = true` dari baris, subtotal, pajak, dan
  grand total; baris **Rebate** tetap tampil negatif. Folio internal tetap menampilkan baris void
  dengan garis coret + badge **VOID**.
- **Demo Mode** menyertakan satu mid-shift drop, satu pembayaran City Ledger, satu refund tunai, dan
  checklist/varian pada shift tertutup, sehingga seluruh alur dapat dicoba tanpa Supabase.

---

## 6. Platform SaaS, Langganan & Admin Pemilik Sistem

### 6.1 Arti & Definisi

- **Partner** = hotel yang memakai aplikasi ini sebagai tenant (`properties`). Setiap partner punya
  satu workspace, peran Owner, dan status langganan sendiri.
- **Paket (Plan)** = kuota dasar kamar + harga dasar bulanan. Lima paket resmi:
  `STARTER` (5 kamar, Rp 50.000), `BASIC` (10 kamar, Rp 100.000), `GROWTH` (15 kamar, Rp 125.000),
  `STANDARD` (20 kamar, Rp 150.000), `PRO` (50 kamar, Rp 200.000).
- **Kamar Tambahan (Add-On)** = `extra_rooms`, berlaku untuk **semua** paket, **Rp 15.000 per kamar
  per bulan**. Nilainya `>= 0`.
- **Kuota Kamar** = `plan.baseRooms + extra_rooms`. Ini batas fisik jumlah kamar yang boleh dibuat
  partner di Settings → Kamar & Kategori.
- **Status Langganan** = `TRIAL` (14 hari gratis), `ACTIVE` (berbayar / diperpanjang admin),
  `SUSPENDED` (dihentikan sementara oleh Pemilik Sistem).
- **Pemilik Sistem** = akun platform (bukan staf hotel) yang terdaftar di `public.platform_admins` dan
  lolos `public.is_platform_admin()`. Pemilik Sistem memakai pintu masuk terpisah `/admin/login`.
- **MRR (Monthly Recurring Revenue)** = total `monthlyPrice` dari semua hotel berstatus `ACTIVE`.

Rumus harga (fungsi murni di `src/lib/billing.ts`, dipakai form, action, dan konsol admin):

```
maxRooms      = plan.baseRooms + extra_rooms
monthlyPrice  = plan.basePrice + (extra_rooms × 15.000)
```

Contoh rekomendasi otomatis `recommendPlanForRooms()` — selalu kombinasi termurah:

| Butuh kamar | Kombinasi termurah | Alasan |
| --- | --- | --- |
| 11 | `BASIC` + 1 kamar tambahan = **Rp 115.000** | lebih murah dari `GROWTH` Rp 125.000 |
| 12 | `GROWTH` + 0 kamar tambahan = **Rp 125.000** | lebih murah dari `BASIC` + 2 (Rp 130.000) |
| 55 | `PRO` + 5 kamar tambahan = **Rp 275.000** | jauh lebih murah dari `STANDARD` + 35 (Rp 675.000) |

### 6.2 Kegunaan

- **Onboarding mandiri**: hotel baru mendaftar sendiri di `/register`, langsung mendapat trial 14 hari
  tanpa kartu kredit dan tanpa menunggu admin membuatkan akun.
- **Harga transparan**: form pendaftaran menampilkan paket rekomendasi, kamar tambahan, dan tagihan
  bulanan **setelah** trial, sehingga partner tidak terkejut saat masa trial berakhir.
- **Komersial yang adil untuk kamar kecil dan besar**: hotel 8 kamar cukup `STARTER`, hotel 55 kamar
  memakai `PRO` + 5 kamar tambahan — bukan memaksa satu paket besar yang mahal.
- **Perlindungan pendapatan platform**: kuota kamar ditegakkan di server action, dan kolom langganan
  hanya boleh diubah Pemilik Sistem (trigger `guard_property_subscription`). Partner tidak bisa
  menaikkan paketnya sendiri dari browser.
- **Kontrol operasional dari satu layar**: Pemilik Sistem melihat seluruh partner, kuota terpakai,
  tagihan bulanan, status, dan tanggal buku (business date) dalam satu tabel, lalu memperpanjang atau
  menangguhkan langganan dengan satu klik.

### 6.3 Alur UX

**Pendaftaran partner (`/register`)**:

1. Isi **Nama Hotel**, **Kota**, **Nama Owner**, **Email**, **Password**, dan **Perkiraan Jumlah Kamar**.
2. Kartu **Rekomendasi paket** langsung menghitung ulang setiap kali jumlah kamar berubah: nama paket,
   kamar tambahan (bila ada), harga setelah trial, kuota kamar, dan badge **Gratis Trial 14 Hari**.
   Tautan **Lihat semua paket** menampilkan lima paket resmi beserta kamar dasar dan harga dasarnya.
3. Submit → Supabase Auth membuat user, lalu `bootstrap_property(p_name, p_full_name, p_email,
   p_city, p_plan, p_extra_rooms)` membuat properti, meal plan default, rate plan default, 4 peran
   sistem, dan menetapkan pendaftar sebagai Owner. Rekomendasi dihitung ulang di server, jadi angka
   yang tersimpan selalu cocok dengan jumlah kamar.
4. Bila Supabase mewajibkan konfirmasi email, layar menampilkan pesan untuk konfirmasi lalu login
   (properti dan trial dibuat otomatis saat login pertama). Bila konfirmasi tidak wajib, partner
   langsung diarahkan ke `/dashboard`.

**Login partner (`/login`)**: email + password. Tautan di bawah kartu login adalah
**Daftar Hotel Baru — Gratis Trial 14 Hari** menuju `/register`. Halaman ini tidak menautkan
`/admin/login`; konsol Pemilik Sistem adalah pintu masuk terpisah.

**Gerbang langganan (layout `(app)`)**:

1. Setelah `requireViewer()`, layout menghitung status langganan properti.
2. Bila `SUSPENDED`, atau `TRIAL` dengan `trial_ends_at < now()`, atau `ACTIVE` dengan
   `subscription_ends_at < now()`, seluruh modul partner diganti layar **Langganan Ditangguhkan /
   Berakhir** yang menampilkan nama hotel, paket, tagihan bulanan, jatuh tempo, tombol
   **Hubungi Admin via WhatsApp**, dan tombol **Logout**. Data tidak dihapus.
3. **Demo Mode tidak pernah melewati gerbang ini** — viewer demo selalu dianggap aktif, sehingga
   workspace demo tetap bisa dijelajahi tanpa Supabase.

**Kuota kamar (`/settings` → Kamar & Kategori)**: baris kuota menampilkan `8 / 10 kamar` dan
`Paket Basic`. Bila kuota penuh, baris berubah merah dan muncul ajakan menghubungi admin
(+Rp 15.000/kamar) atau upgrade paket. Menekan **Add** saat kuota penuh ditolak oleh server dengan
pesan *"Kuota kamar paket Anda sudah penuh. Hubungi admin untuk tambah kamar (+Rp 15.000/kamar) atau
upgrade paket."*

**Login Pemilik Sistem (`/admin/login`)**: halaman gelap terpisah (bukan `AuthShell` partner). Setelah
`signInWithPassword`, server memanggil `is_platform_admin()`. Bila `false`, sesi langsung di-sign out
dan pesan **"Akses ditolak — khusus Pemilik Sistem."** ditampilkan.

**Dashboard Pemilik Sistem (`/admin`)**:

1. Proteksi ganda: middleware mengarahkan pengunjung tanpa sesi ke `/admin/login`, dan halaman
   memanggil `requirePlatformAdmin()` (redirect bila bukan admin).
2. **KPI cards**: Total Hotel Partner (dengan rincian aktif/trial/suspended), Total Kamar Dikelola,
   Estimasi MRR bulanan (hanya `ACTIVE`), dan Segera Jatuh Tempo (≤ 7 hari).
3. **Tabel Manajemen Partner** dengan pencarian (nama hotel / kota) dan filter status. Kolom: Hotel &
   Kota, Kuota Kamar (`terpakai / max`), Paket & Add-On, Tagihan/Bln, Status, Jatuh Tempo, Tanggal
   Buku, Aksi.
4. **Aksi cepat per hotel**: **Ubah Paket / Kamar** (sheet berisi paket, kamar tambahan, status,
   tanggal berlaku sampai, dan perhitungan `Rp` langsung), **Perpanjang +30 Hari**, serta
   **Suspend / Aktifkan**.

### 6.4 Relasi Data

| Objek | Isi | Catatan |
| --- | --- | --- |
| `properties.subscription_plan` | `STARTER`/`BASIC`/`GROWTH`/`STANDARD`/`PRO` | default `STARTER`, dijaga CHECK constraint |
| `properties.extra_rooms` | kamar tambahan `>= 0` | Rp 15.000/kamar/bulan |
| `properties.subscription_status` | `TRIAL`/`ACTIVE`/`SUSPENDED` | `TRIAL` untuk properti baru |
| `properties.trial_ends_at` | `now() + interval '14 days'` saat bootstrap | dipakai gerbang saat status `TRIAL` |
| `properties.subscription_ends_at` | akhir siklus berbayar | diisi admin saat aktivasi/perpanjangan |
| `properties.city` | kota hotel | tampil di konsol admin |
| `platform_admins` | `user_id` (PK), `email`, `full_name`, `created_at` | RLS: hanya baris sendiri yang bisa dibaca |
| `is_platform_admin()` | `security definer`, `set search_path = public` | satu-satunya sumber kebenaran "apakah dia Pemilik Sistem" |
| `admin_list_properties()` | semua properti + kolom langganan + `active_rooms`, `monthly_reservations`, `current_business_date` | `raise exception 'FORBIDDEN'` bila bukan admin |
| `admin_update_property_subscription(...)` | ubah paket, kamar tambahan, status, tanggal berakhir | `raise exception 'FORBIDDEN'` bila bukan admin |

Migrasi `0016_saas_platform_admin.sql` juga:

- **Backfill aman**: properti lama dengan `trial_ends_at` dan `subscription_ends_at` dua-duanya `null`
  diubah menjadi `ACTIVE` dengan `subscription_ends_at = now() + interval '30 days'` — hotel yang
  sudah berjalan tidak pernah terkunci karena rilis ini.
- **Trigger `properties_guard_subscription`**: pada `INSERT` oleh non-admin, status dipaksa `TRIAL`
  dengan `trial_ends_at` maksimal 14 hari dari sekarang (tidak ada trial abadi, tidak ada properti
  baru berstatus `ACTIVE` tanpa admin). Pada `UPDATE` oleh non-admin, perubahan kolom langganan
  ditolak dengan `FORBIDDEN`.
- **Overload dibersihkan**: `bootstrap_property(text, text, text)` di-drop sebelum versi 6 parameter
  dibuat, supaya pemanggilan named-argument (supabase-js / PostgREST) tidak ambigu. Semua parameter
  lama tetap punya default, jadi pemanggil v1.0–v1.10 tetap berjalan.

### 6.5 Pengaruh ke Sistem & Laporan

- **Konsistensi harga di semua permukaan**: form pendaftaran, Settings, layar gerbang, dan konsol
  admin memakai `src/lib/billing.ts` yang sama (`maxRoomsFor`, `monthlyPriceFor`,
  `recommendPlanForRooms`). Tidak ada duplikasi rumus di komponen.
- **MRR dan jatuh tempo dihitung dari data, bukan disimpan**: konsol admin menjumlahkan `monthlyPrice`
  properti `ACTIVE` setiap kali halaman dibuka, sehingga koreksi paket langsung terlihat di KPI.
  Hotel `SUSPENDED` tidak dihitung MRR dan tidak masuk "Segera Jatuh Tempo".
- **Kuota kamar berefek ke operasional**: kamar yang tidak bisa dibuat berarti room board, housekeeping,
  dan forecast juga tidak bertambah. Upgrade kuota selalu lewat Pemilik Sistem, bukan lewat settings
  partner.
- **Laporan akuntansi hotel tidak berubah**: kolom langganan berada di `properties`, bukan di
  `folio_charges` / `payments`, sehingga laporan revenue, tax, occupancy, receivables, dan shift tidak
  terpengaruh. Tanggal buku (`current_business_date`) tetap milik Night Audit.
- **Audit & keamanan**: hanya Pemilik Sistem yang bisa mengubah billing; partner hanya melihat status
  langganannya sendiri. Gerbang langganan bersifat read-only — tidak menghapus atau menulis data hotel.

### 6.6 Multi-Properti & Property Switcher (v1.12)

**Arti & Definisi**

- **Membership** = satu baris `public.property_memberships` yang menghubungkan satu akun login
  (`auth.users.id`) dengan satu properti beserta perannya. Satu akun boleh punya beberapa membership —
  inilah yang membuat satu Owner bisa mengelola beberapa cabang.
- **Properti Aktif** = cabang yang sedang dilihat. Disimpan di `public.user_active_property` (satu baris
  per user) dan dipakai oleh `public.current_property_id()`, sehingga **semua** RLS, modul, dan laporan
  membaca cabang yang sama.
- **Property Switcher** = dropdown di header (mobile) dan topbar/sidebar (desktop) yang muncul **hanya
  bila akun punya 2 membership aktif atau lebih**.

**Kegunaan**

- Owner grup hotel bisa berpindah cabang tanpa logout dan tanpa membuka browser lain.
- Semua angka (Today, Rooms, Finance, Reports, Settings) langsung mengikuti cabang yang dipilih.
- Cabang yang langganannya ditangguhkan **tidak** mengunci akun: gerbang langganan menampilkan pilihan
  pindah ke cabang lain yang masih aktif.

**Alur UX**

1. `(app)/layout.tsx` memanggil `getMyProperties()` (`src/lib/properties.ts`) → RPC
   `list_my_properties()` untuk viewer non-demo. Demo Mode tidak memanggil RPC (switcher tidak muncul).
2. Bila hasilnya ≥ 2 properti, header menampilkan tombol nama hotel + ikon chevron. Klik → daftar
   properti (nama, kota, peran, badge **Aktif**, dan peringatan bila langganan cabang itu tidak aktif).
3. Memilih cabang lain menjalankan server action `switchActiveProperty(propertyId)`
   (`src/app/actions/property.ts`) → RPC `switch_active_property(p_property_id)` → `router.refresh()`.
   Layout, halaman, dan data langsung dirender ulang untuk cabang baru tanpa logout.
4. RPC menolak properti yang tidak punya membership aktif (`FORBIDDEN`), sehingga URL/aksi tidak bisa
   dipakai untuk mengintip cabang lain.

**Relasi Data**

| Objek | Isi | Catatan |
| --- | --- | --- |
| `property_memberships` | `user_id`, `property_id`, `role_id`, `full_name`, `email`, `is_active`, `unique (user_id, property_id)` | RLS `SELECT` untuk baris sendiri **dan** baris properti aktif (agar Owner bisa melihat daftar tim). |
| `user_active_property` | `user_id` (PK), `property_id`, `updated_at` | RLS `SELECT`/`UPDATE` hanya baris sendiri. |
| `current_property_id()` | `user_active_property` → verifikasi membership aktif → membership aktif pertama → `staff.property_id` | Fallback berlapis: bila cabang aktif dinonaktifkan, user otomatis kembali ke cabang lain yang masih aktif. |
| `list_my_properties()` | `property_id`, `name`, `city`, `role_name`, `subscription_status`, `is_current` | `security definer`, `set search_path = public`, hanya membership `is_active = true`. |
| `switch_active_property(p_property_id)` | upsert `user_active_property` + sinkron `staff.property_id` / `staff.role_id` | Menjaga query lama yang masih membaca `public.staff` tetap konsisten. |
| `staff` (legacy) | tetap satu baris per user | Ditulis ulang oleh switch/bootstrap agar v1.0–v1.11 tidak berubah perilaku. |

**Backfill tanpa pemutusan**: migrasi menyalin semua baris `staff` yang sudah ada menjadi
`property_memberships` dan `user_active_property` (`on conflict do nothing`). Deployment lama langsung
punya satu membership per akun, jadi tidak ada hotel yang kehilangan akses setelah upgrade.

### 6.7 Onboarding Terbantu: "+ Tambah Hotel Partner" (v1.12)

**Kegunaan** — Pemilik Sistem bisa membuka hotel untuk partner tanpa menunggu partner mendaftar
sendiri, dan bisa menambah cabang ke akun Owner yang sudah ada (email sama, tanpa membuat akun baru).

**Alur UX (`/admin`)**

1. Tombol **+ Tambah Hotel Partner** di header tabel membuka sheet berisi: **Nama Hotel**, **Kota**,
   **Nama Owner**, **Email Owner**, **Password Awal** (opsional), **Paket** (`STARTER`–`PRO`),
   **Extra Rooms** dengan pratinjau `Rp` bulanan langsung dari `src/lib/billing.ts`, dan
   **Status Awal** (`TRIAL` 14 hari atau `ACTIVE` 30 hari).
2. Catatan di field password: *"Kosongkan jika ingin menambahkan cabang baru ke akun Owner yang sudah
   terdaftar."*
3. Server action `adminProvisionProperty` (`src/app/actions/platform.ts`):
   - menolak bila bukan Pemilik Sistem (`getPlatformAdmin()`),
   - memakai `supabaseAdmin` (`SUPABASE_SERVICE_ROLE_KEY`) untuk mencari user berdasarkan email atau
     membuat user baru **auto-confirmed** (`email_confirm: true`),
   - memanggil RPC `admin_provision_property(...)`,
   - `revalidatePath("/admin")` lalu menampilkan toast sukses berisi detail login.
4. Bila `SUPABASE_SERVICE_ROLE_KEY` belum diisi, action mengembalikan pesan Indonesia yang jelas
   (bukan error 500).

**Isi RPC `admin_provision_property(p_owner_user_id, p_owner_full_name, p_owner_email, p_name, p_city,
p_plan, p_extra_rooms, p_status, p_ends_at)`** — dijaga `is_platform_admin()` atau service role
(`auth.uid()` null):

- membuat properti + kolom langganan (`TRIAL` → `trial_ends_at`, `ACTIVE` → `subscription_ends_at`),
- mengisi `current_business_date`,
- seed Meal Plan `RO` / `RB`, Rate Plan `BAR` / `CORP` / `PROMO`, dan 4 peran (`Owner`,
  `Front Office`, `Housekeeping`, `Finance`),
- menautkan Owner sebagai `Owner` di `property_memberships`,
- membuat baris `staff` bila user belum punya, dan mengisi `user_active_property` **hanya** bila user
  belum punya cabang aktif (menambah cabang ke-2 tidak memindahkan cabang yang sedang dipakai).

### 6.8 Manajemen Akun Staf oleh Owner (v1.12)

**Kegunaan** — Owner tidak perlu lagi membuat akun di dashboard Supabase. Semua akun staf dibuat,
diubah perannya, dan dinonaktifkan dari `/settings` → **Peran & Hak Akses** → **Tim / Staf**.

**Alur UX**

1. Daftar **Tim / Staf** menampilkan seluruh `property_memberships` milik **properti aktif**:
   nama, email, role, dan status **Aktif** / **Nonaktif**. Baris akun sendiri diberi badge **Anda**.
2. **+ Tambah Staf** membuka sheet berisi **Nama Lengkap**, **Email**, **Password Awal**
   (minimal 6 karakter, opsional bila email sudah punya akun), dan **Role** (dropdown peran properti
   ini saja).
3. Server action `createStaffMember` (`src/app/actions/settings.ts`) wajib lolos
   `actionContext("settings.manage")`, membuat user auto-confirmed lewat `SUPABASE_SERVICE_ROLE_KEY`
   (atau memakai ulang user yang sudah ada), lalu memanggil `owner_upsert_membership(...)`.
4. **Ubah Role** menyimpan peran baru pada membership properti ini; **Nonaktifkan / Aktifkan**
   mengubah `is_active`. Keduanya juga menyinkronkan `staff` dan `user_active_property` agar query
   legacy tetap benar.
5. Owner **tidak bisa** menonaktifkan atau menurunkan peran akunnya sendiri (RPC melempar
   `CANNOT_DEACTIVATE_SELF` / `CANNOT_DEMOTE_SELF`).

**Relasi Data**

| Objek | Isi | Catatan |
| --- | --- | --- |
| `owner_upsert_membership(p_user_id, p_role_id, p_full_name, p_email, p_is_active)` | tambah / ubah membership properti aktif | `security definer`; guard `has_permission('settings.manage')` + role harus milik properti ini |
| `property_memberships` | sumber kebenaran daftar tim | nonaktif = `is_active = false`, riwayat transaksi tetap utuh |
| `staff` | disinkronkan otomatis | bila staf punya cabang lain, baris `staff` dipindah ke cabang itu; bila tidak, `is_active = false` |

**Login pertama staf**: `bootstrap_property()` pada login berikutnya mendeteksi membership aktif dan
langsung membuat baris `staff` untuk cabang tersebut — staf baru **tidak** pernah membuat hotel baru
secara tidak sengaja.

### 6.9 CRUD Penuh Kamar di Settings → Kamar (v1.12.1)

**Arti & Definisi**

- **Kamar fisik** = satu baris `public.rooms` (`room_number`, `floor`, `room_type_id`, `status`) milik satu
  properti. Sebelum v1.12.1 tab **Kamar & Kategori** hanya bisa **menambah** kamar.
- **Edit Kamar** = mengubah **Nomor Kamar**, **Lantai**, dan **Kategori / Tipe Kamar** tanpa membuat baris
  baru, sehingga ID kamar, riwayat housekeeping, dan relasi reservasi tetap utuh.
- **Hapus Kamar** = menghapus permanen kamar yang **belum pernah dipakai reservasi**. Kuota kamar paket
  langsung berkurang 1 pemakaian, jadi slot itu bisa dipakai kamar lain.

**Kegunaan**

- Salah ketik nomor/lantai saat setup hotel bisa diperbaiki sendiri oleh Owner, tanpa SQL dan tanpa
  menghapus lalu membuat ulang kamar.
- Kamar yang batal dibangun atau tidak jadi dioperasikan bisa dihapus agar kuota paket tidak terbuang.
- Riwayat transaksi tetap aman: kamar yang sudah punya reservasi **tidak** bisa dihapus.

**Alur UX**

1. Buka **Settings → Kamar & Kategori**. Setiap kartu kamar menampilkan ikon **pensil** (Edit) dan
   **tempat sampah** (Hapus) bila peran Anda punya `settings.manage`.
2. **Edit** membuka sheet berisi Nomor Kamar, Lantai, dan Kategori Kamar (hanya kategori properti ini).
   Simpan → server action `updateRoom`.
3. **Hapus** membuka dialog konfirmasi berisi penjelasan konsekuensi. Tombol **Hapus Kamar Permanen**
   memanggil server action `deleteRoom`.
4. Toast/message hasil aksi muncul di sheet: sukses, atau salah satu pesan penolakan di bawah.

**Aturan validasi (server action `src/app/actions/settings.ts`)**

| Kondisi | Pesan |
| --- | --- |
| `room_number` kosong | `Nomor kamar wajib diisi.` |
| `room_number` sudah dipakai kamar lain di properti yang sama | `Nomor kamar sudah digunakan di properti ini.` |
| `room_type_id` bukan milik properti aktif | `Kategori kamar tidak ditemukan di properti ini.` |
| Kamar punya reservasi `CONFIRMED` / `IN_HOUSE` | `Kamar tidak dapat dihapus karena masih memiliki reservasi aktif.` |
| Kamar punya reservasi historis (`CHECKED_OUT` / `CANCELLED` / `NO_SHOW`) atau tercatat di `room_moves` | `Kamar sudah memiliki riwayat transaksi dan tidak dapat dihapus permanen. Ubah nomor/tipe atau set Out of Order jika sedang renovasi.` |
| Kamar tanpa reservasi | Dihapus permanen (log housekeeping yatim dibersihkan lebih dulu), kuota bertambah 1. |

**Relasi Data**

| Objek | Isi | Catatan |
| --- | --- | --- |
| `rooms` | `room_number`, `floor`, `room_type_id`, `status` | `unique (property_id, room_number)` menjaga duplikasi di level database. |
| `reservations` | `room_id`, `status` | Sumber keputusan boleh/tidaknya hapus. Reservasi aktif memblokir, riwayat juga memblokir. |
| `room_moves` | `from_room_id`, `to_room_id` | Kamar yang pernah menjadi tujuan pindah kamar tetap dianggap punya riwayat. |
| `housekeeping_logs` | `room_id` | FK `on delete cascade`; v1.12.1 tetap menghapus log yatim lebih dulu agar aman. |
| `rooms_update_settings` (RLS) | policy `update` untuk `settings.manage` | Policy v1.0 hanya menerima izin `rooms`; policy tambahan ini menyamakan izin dengan layar Settings. |

**Pengaruh ke Sistem & Laporan**

- **Kuota kamar** dihitung dari jumlah baris `rooms` per properti (`subscriptionOf`). Menghapus kamar
  tanpa riwayat langsung mengembalikan 1 slot; menambah kamar tetap dijaga kuota.
- **Room board, housekeeping, forecast, dan occupancy** membaca `rooms` secara langsung, jadi perubahan
  nomor/lantai/kategori langsung terlihat tanpa migrasi data.
- **Laporan historis tidak berubah**: kamar dengan riwayat tidak bisa dihapus, dan nomor kamar pada
  reservasi lama tetap tersimpan sebagai referensi di `reservations.room_id`.
- **Demo Mode** tetap read-only: tombol Edit/Hapus tampil, dan aksi mengembalikan pesan demo yang sama
  seperti aksi Settings lain.

### 6.10 Assign Cabang: Penugasan Staf Multi-Cabang (v1.12.1)

**Arti & Definisi**

- **Cabang yang dapat dikelola** = properti tempat `auth.uid()` punya baris `property_memberships`
  aktif dengan peran yang memuat `settings.manage`. Daftarnya datang dari RPC
  `list_manageable_properties()` beserta daftar peran tiap cabang.
- **Assign Cabang** = bagian di modal **+ Tambah Staf** / **Edit Staf** yang memungkinkan satu akun login
  ditugaskan ke beberapa cabang sekaligus.

**Kegunaan**

- Owner grup hotel cukup membuat **satu akun** untuk staf yang bekerja di beberapa cabang (mis. staf
  front office yang berpindah shift antar hotel), tanpa membuat email kedua.
- Peran tiap cabang tetap mengikuti struktur peran cabang tersebut, sehingga staf bisa menjadi
  `Front Office` di cabang A dan `Housekeeping` di cabang B.

**Alur UX**

1. Tab **Peran & Hak Akses → Tim / Staf** memuat `list_manageable_properties()` (viewer non-demo).
2. **Bila hanya 1 properti dikelola**, form **+ Tambah Staf** tidak berubah sama sekali: Nama, Email,
   Password, Role properti aktif. Tidak ada bagian Assign Cabang.
3. **Bila 2 properti atau lebih**, muncul bagian **Assign Cabang** berisi checkbox per cabang. Cabang
   aktif otomatis tercentang dan diberi badge **Aktif**.
4. Memilih **Role** utama otomatis mencocokkan peran dengan **nama yang sama** di setiap cabang yang
   dicentang. Bila sebuah cabang tidak punya peran dengan nama tersebut (peran kustom berbeda), muncul
   dropdown **Peran di cabang ini** agar Owner bisa memilih sendiri.
5. Submit memanggil server action `createStaffMember`: akun login dibuat/ditemukan **sekali** lewat
   `SUPABASE_SERVICE_ROLE_KEY`, lalu `owner_upsert_branch_membership(...)` dipanggil untuk setiap cabang
   yang dicentang. Toast sukses menyebut jumlah cabang, mis. `Staf berhasil ditambahkan ke 2 cabang.`
6. Tombol **Edit Staf & Cabang** (muncul hanya saat 2+ cabang) membuka sheet edit: ubah nama, ubah peran
   di cabang aktif, dan centang cabang tambahan. Server action `saveStaffBranches` menyimpan peran cabang
   aktif lewat `owner_upsert_membership(...)` lalu menambahkan cabang lain lewat
   `owner_upsert_branch_membership(...)`.

**Relasi Data**

| Objek | Isi | Catatan |
| --- | --- | --- |
| `has_property_permission(p_property_id, p_permission)` | `boolean` | `stable`, `security definer`, `set search_path = public`. Membaca membership aktif + `roles.permissions` cabang tersebut (atau `roles.is_system_owner`). |
| `list_manageable_properties()` | `property_id`, `name`, `city`, `is_current`, `roles` (jsonb `{id, name, is_system_owner}`) | Hanya cabang dengan `settings.manage`. Dipakai untuk checkbox cabang dan pencocokan peran. |
| `owner_upsert_branch_membership(p_property_id, p_user_id, p_role_id, p_full_name, p_email, p_is_active)` | satu membership per cabang | Menolak `FORBIDDEN`, `ROLE_NOT_FOUND`, `CANNOT_DEACTIVATE_SELF`, `CANNOT_DEMOTE_SELF`; menjaga `staff` dan `user_active_property` seperti `owner_upsert_membership`. |
| `property_memberships` | satu baris per (user, cabang) | Sumber kebenaran daftar tim tiap cabang. |
| `staff` (legacy) | tetap satu baris per user | Disinkronkan RPC agar query v1.0–v1.12.0 tetap benar. |

**Pengaruh ke Sistem & Laporan**

- **Tidak ada perubahan pada modul operasional.** Staf yang ditugaskan ke cabang baru melihat cabang itu
  di **Property Switcher** pada login berikutnya, dan semua laporan tetap per cabang.
- **Peran tidak diwariskan antar cabang.** Setiap cabang menyimpan `roles` sendiri; itulah sebabnya UI
  mencocokkan peran berdasarkan nama dan menyediakan dropdown per cabang.
- **Tidak ada pencabutan akses lewat checkbox.** Menghapus centang tidak menonaktifkan membership —
  pencabutan tetap lewat tombol **Nonaktifkan** di cabang tersebut, agar salah klik tidak memutus akses.
- **Demo Mode** tidak memanggil `list_manageable_properties()`, sehingga bagian Assign Cabang tidak
  muncul dan alur demo tetap identik dengan v1.12.0.

---

### 6.11 Menu Profil di Header: Edit Nama, Ubah Password & Keluar (v1.12.2)

**Arti & Definisi**

- **Menu Profil** = popover yang terbuka dari **avatar inisial** di sudut kanan atas header (mobile dan
  desktop). Isinya identitas akun (nama lengkap, email, badge peran pada properti aktif) dan tiga aksi:
  **Edit Profil**, **Ubah Password**, dan **Sign Out / Keluar**.
- **Nama Lengkap** = `staff.full_name` untuk properti aktif dan `property_memberships.full_name` untuk
  setiap cabang. Satu nama dipakai di seluruh cabang.
- **Email login** = email Supabase Auth. **Tidak** diubah dari menu ini; kolomnya hanya-baca.

**Kegunaan**

- Staf dapat memperbaiki nama yang tampil di header, registration card, dan dokumen tanpa meminta Owner
  membuka Settings → Tim.
- Staf dapat mengganti password sendiri tanpa akses email dan tanpa izin `settings.manage`.
- Keluar dari aplikasi tersedia di semua layar, bukan hanya di Settings.

**Alur UX**

1. Ketuk/klik avatar inisial di kanan atas → popover terbuka dengan header akun (nama, email, badge
   peran properti aktif + nama properti).
2. **Edit Profil** membuka sheet berisi **Nama Lengkap** (wajib, di-trim) dan **Email** yang dinonaktifkan
   dengan catatan *"Email login tidak dapat diubah di sini."*
3. Submit menjalankan server action `updateMyProfile`: RPC `update_my_profile(full_name)` lalu
   `supabase.auth.updateUser({ data: { full_name } })`, kemudian `router.refresh()` sehingga inisial dan
   nama di header langsung berubah. Toast: *"Nama lengkap berhasil diperbarui."*
4. **Ubah Password** membuka sheet dengan tiga kolom berikon mata (show/hide): **Password Saat Ini**,
   **Password Baru** (minimal 6 karakter), **Konfirmasi Password Baru**.
5. Submit menjalankan server action `changeMyPassword`: verifikasi ulang dengan
   `signInWithPassword({ email, password: currentPassword })` lebih dulu — salah password menghasilkan
   *"Password saat ini tidak sesuai."* dan tidak ada yang ditulis. Setelah verifikasi lolos,
   `supabase.auth.updateUser({ password: newPassword })` dijalankan. Toast:
   *"Password berhasil diperbarui."* dan sheet tertutup.
6. **Sign Out / Keluar** berwarna merah di bagian bawah, dipisahkan garis, memanggil server action
   `signOut` (Supabase Auth `signOut()` + redirect `/login`).
7. Popover menutup saat klik di luar atau tombol `Escape`; membuka salah satu modal juga menutup popover.
8. **Demo Mode** tetap bisa membuka menu, tetapi kedua modal hanya menampilkan pemberitahuan sopan
   *"Perubahan profil tidak tersedia di Mode Demo."* / *"Ubah password tidak tersedia di Mode Demo."*

**Relasi Data**

| Objek | Isi | Catatan |
| --- | --- | --- |
| `update_my_profile(p_full_name text)` | `jsonb` `{ user_id, full_name }` | `security definer`, `set search_path = public`, `execute` hanya untuk `authenticated`. Menolak `AUTH_REQUIRED` dan `FULL_NAME_REQUIRED`. |
| `staff` | `full_name` untuk properti aktif | Diperbarui `where id = auth.uid()` sehingga seluruh query v1.0–v1.12.1 ikut berubah. |
| `property_memberships` | `full_name` per cabang | Diperbarui `where user_id = auth.uid()` agar nama konsisten di semua cabang pada Property Switcher. |
| `auth.users` | `user_metadata.full_name`, `encrypted_password` | Ditulis **hanya** lewat `supabase.auth.updateUser()`; tidak ada kolom password di `public`. |

**Pengaruh ke Sistem & Laporan**

- **Tidak ada perubahan pada modul operasional, perhitungan uang, shift, Night Audit, atau laporan.**
  Nama hanya label; peran, izin, dan `current_property_id()` tidak berubah.
- **Password tidak pernah menyentuh database aplikasi.** Verifikasi memakai sesi Supabase Auth, dan
  password baru dikirim langsung ke Supabase Auth melalui koneksi server.
- **Tidak ada izin baru.** Setiap pengguna terautentikasi hanya bisa mengubah **akunnya sendiri**
  (`auth.uid()`); tidak ada RPC yang menerima `user_id` lain, sehingga tidak ada jalur untuk mengubah
  profil staf lain dari menu ini.
- **Demo Mode** tidak memanggil RPC maupun Supabase Auth, sehingga workspace demo tetap read-only.

### 6.12 Harga per Malam, Konfirmasi Reservasi (PDF) & Kerahasiaan Tarif OTA (v1.13)

Tiga masalah operasional diselesaikan dalam satu release: harga kamar yang berbeda antar malam,
dokumen konfirmasi yang bisa dicetak/disimpan tamu, dan tarif OTA yang tidak boleh terlihat tamu.
Semua tetap memakai satu reservasi (tidak ada pemecahan booking), dan **perhitungan internal Finance,
Reports, serta Income Audit tidak berubah**.

**a. Harga per malam (`Atur Harga per Malam`)**

| Hal | Aturan |
| --- | --- |
| Kapan muncul | Hanya saat durasi **≥ 2 malam** di modal **Reservasi Baru** dan **Edit Reservasi**. Durasi 1 malam tetap ringkas seperti v1.0–v1.12.2 (satu kolom tarif). |
| Bentuk UI | Tombol lipat **`Atur Harga per Malam`**. Saat dibuka, setiap malam tampil sebagai baris (`Malam 1 • 11 Des`, `Malam 2 • 12 Des`, …) yang **sudah terisi tarif hasil hitung** sehingga staf hanya mengubah malam yang berbeda (weekday vs weekend, potongan malam tertentu). |
| Perhitungan total | `Total Harga Kamar` = **jumlah semua malam**. Service charge dan PB1 dihitung dari total tersebut oleh `src/lib/charges.ts` (tidak ada rumus baru). |
| Ganti tanggal | Jika Check-In / Check-Out berubah, daftar malam disusun ulang dari tanggal baru; harga malam yang masih ada dipertahankan, malam baru memakai tarif dasar. `nightly_rates` lama tidak pernah "menempel" pada tanggal yang salah. |
| Tombol `Samakan semua malam` | Mengosongkan seluruh override sehingga kembali ke satu tarif dasar (kolom `nightly_rates` menjadi `null`). |
| Penyimpanan | `public.reservations.nightly_rates` (**jsonb**, nullable) berisi array terurut `{ "date": "YYYY-MM-DD", "rate": number }`. `null` berarti "satu harga untuk semua malam" (perilaku v1.0–v1.12.2). |
| `room_rate` & `room_total` | Saat malam berbeda, `room_rate` menyimpan **rata-rata** malam (kolom lama tetap wajar untuk laporan per kamar) dan `room_total` menyimpan **jumlah semua malam**, sehingga `total_amount`, service charge, PB1, dan seluruh laporan tetap konsisten. |
| Demo Mode | Dataset demo menyertakan satu reservasi dengan harga weekday + weekend berbeda, sehingga rincian per malam bisa dicoba tanpa Supabase. |

**b. `Konfirmasi Reservasi (PDF)` vs `Kirim Bill (WA)`**

| Tombol | Fungsi | Isi |
| --- | --- | --- |
| **`Konfirmasi Reservasi`** (menggantikan `Salin Konfirmasi WA`) | Membuka **`ReservationConfirmationSheet`** — pratinjau surat konfirmasi siap cetak dengan tombol **`Cetak / Simpan PDF`** (`window.print()`). | Header properti (nama hotel, legal name, kota/alamat, telepon/email), judul **`KONFIRMASI RESERVASI`**, Booking Code, status, nama tamu, telepon, ID/KTP/Paspor, kewarganegaraan, jaminan, segmen/sumber, Check-In & Check-Out (14:00 / 12:00), durasi, dewasa/anak, kategori & nomor kamar (jika sudah di-assign), meal plan, rate plan, catatan khusus, dan **Ringkasan Tarif & Pembayaran**. |
| **`Kirim Bill (WA)`** (nama baru dari `Kirim WA`) | Mengirim **ringkasan folio/tagihan** ke WhatsApp tamu lewat tautan `wa.me`. | Ringkasan tagihan: kamar (atau `OTA`), biaya tambahan, total, pembayaran, dan sisa. |

CSS cetak `#reservation-confirmation-print` di `src/app/globals.css` menyembunyikan seluruh chrome
aplikasi (header, sidebar, tombol, overlay) sehingga **hanya surat konfirmasi** yang keluar di kertas
A4/A5, tanpa `Rp 0` atau baris kosong yang aneh.

**c. Kerahasiaan tarif OTA pada dokumen tamu**

`src/lib/ota.ts` menyediakan `isOtaReservation(reservation)` — `true` bila `segment === 'OTA'`,
`source === 'OTA'`, atau `ota_name` terisi — dan konstanta label **`OTA`**. Helper ini dipakai
**hanya** pada dokumen yang dilihat tamu:

| Dokumen | Tarif kamar & subtotal kamar | Biaya tambahan |
| --- | --- | --- |
| Konfirmasi Reservasi (PDF) | Ditampilkan sebagai **`OTA`** (tidak ada Rupiah, tidak ada `Rp 0`) | Rupiah penuh + subtotal yang dibayar di hotel |
| Registration Card / layar & cetak TTD bill (termasuk halaman `/sign/[token]`) | **`OTA`** | — |
| Print Bill / Folio tamu | **`OTA`** pada baris kamar dan subtotal kamar | Rupiah penuh + saldo yang dibayar di hotel |
| Kirim Bill (WA) | **`OTA`** pada baris kamar | Rupiah penuh |

Yang **tidak** berubah: input tarif di form reservasi, ringkasan Folio/Cashier internal, tab Finansial,
Finance, Income Audit, dan seluruh laporan pendapatan tetap membaca `room_rate`, `room_total`, dan
`nightly_rates` yang sebenarnya (net revenue OTA asli). Untuk OTA, konfirmasi juga menutup service
charge dan PB1 kamar karena keduanya adalah bagian dari tarif channel; yang tampil hanya tambahan
yang benar-benar dibayar tamu di hotel.

**d. Pengaruh ke Sistem & Laporan**

- **Tidak ada perubahan** pada `folio_charges`, `payments`, shift, Night Audit, atau rumus pajak.
  Night Audit tetap memposting satu baris kamar per malam dari `room_total`; pada reservasi harga
  per malam, tagihan kamar dicetak sebagai satu baris dengan tabel rincian per malam di bawahnya
  supaya angka di kertas tidak berulang dan tidak saling bertentangan.
- **`nightly_rates` adalah data kontrak reservasi**, bukan pengganti `room_total`. Semua laporan
  (ARR, RevPAR, Income Audit, OTA settlement) tetap membaca nilai uang yang sudah ada.
- **RPC `get_signature_request()`** (v1.13) juga mengembalikan flag `ota`, sehingga halaman tanda
  tangan publik memakai aturan masking yang sama.
- **Demo Mode** tetap read-only; hanya data seed yang bertambah.

### 6.13 Onboarding, /admin & Settings: Zona Waktu + Mode Night Audit (v1.13.1)

Dua keputusan baru diambil **sekali saat hotel dibuat** dan bisa diubah Owner kapan saja:

| Form | Field baru | Nilai |
| --- | --- | --- |
| **Self-Registration Onboarding** (`/register`) | **Zona Waktu** | `WIB — Waktu Indonesia Barat (Asia/Jakarta)` *(default)*, `WITA — Waktu Indonesia Tengah (Asia/Makassar)`, `WIT — Waktu Indonesia Timur (Asia/Jayapura)` |
| **Self-Registration Onboarding** (`/register`) | **Mode Night Audit** | `Manual` (staf tutup buku sendiri) atau `Otomatis (00:00 Lokal)` |
| **`/admin` → `+ Tambah Hotel Partner`** | **Zona Waktu** & **Mode Night Audit** | Idem, dengan catatan helper yang sama |
| **Settings → Profil properti** (butuh `settings.manage`) | **Zona waktu** & **Mode Night Audit** | Idem; tanggal buku tetap read-only |

Cara nilainya masuk ke database:

1. Server action meneruskan `timezone` dan `nightAuditMode` ke RPC `bootstrap_property(...)`
   (`p_timezone`, `p_night_audit_mode`) atau `admin_provision_property(...)`
   (`p_timezone`, `p_night_audit_mode`). Kedua parameter **punya nilai default**
   (`'Asia/Jakarta'`, `'MANUAL'`), jadi pemanggil lama tetap bekerja tanpa perubahan.
2. Kedua RPC memvalidasi nilai (`INVALID_TIMEZONE` / `INVALID_NIGHT_AUDIT_MODE`) lalu langsung
   menetapkan `current_business_date = (now() at time zone v_timezone)::date`. Hotel di WIT yang
   dibuat pukul 23:30 WIB sudah benar sejak hari pertama.
3. Nama argumen PostgREST harus tunggal: migrasi `0021` menghapus dulu signature lama
   (`bootstrap_property(text,text,text,text,text,integer)` dan
   `admin_provision_property(uuid,…,timestamptz)`) sebelum membuat signature baru, mengikuti pola
   migrasi `0016`.
4. Settings menulis langsung ke `properties.timezone` / `properties.night_audit_mode` **hanya bila
   nilainya berubah**, dan trigger `protect_business_date()` tetap menjadi satu-satunya jalur yang
   boleh memajukan tanggal buku.

**Catatan helper di UI** (dipakai konsisten di tiga tempat): *"Tanggal buku otomatis maju setelah
jam 00:00 sesuai zona waktu hotel. Shift kasir yang masih terbuka dan tamu yang belum check-in tetap
dibiarkan untuk staf pagi."*

---

### 6.14 Settings → Segmen Pasar: CRUD Penuh (v1.14.0)

Tab **Segmen Pasar** menampilkan setiap segmen sebagai kartu dengan badge `Default`, `Rp 0`,
`Nonaktif`, kode segmen, dan keterangan. Untuk Owner / `settings.manage` tersedia empat aksi per kartu:

- **Nonaktifkan / Aktifkan** — satu klik, tanpa menghapus riwayat.
- **Rp 0: ON / OFF** — toggle `allow_zero_rate`.
- **Edit** — bottom sheet berisi nama, keterangan, checkbox *Izinkan Tarif Rp 0*, *Aktif di modal
  reservasi*, dan *Jadikan segmen default*.
- **Hapus** — dengan konfirmasi; server menghitung `reservations.segment` lebih dulu dan mengembalikan
  pesan `SEGMENT_IN_USE` bila segmen masih terpakai.

Tombol **Add** membuka sheet **Segmen Pasar Baru** (nama, kode opsional, keterangan, toggle Rp 0).
Semua aksi memanggil `createMarketSegment` / `updateMarketSegment` / `deleteMarketSegment` dan
menyalin hasilnya ke `properties.active_segments` + `properties.default_segment`.

Di **modal Reservasi Baru**, memilih segmen ber-flag Rp 0 memunculkan badge
`Izinkan Rp 0 (Complimentary / House Use)` di bawah pilihan segmen dan badge
`Complimentary / Rp 0` di ringkasan total saat tarif benar-benar nol. `createBooking` tetap menolak
tarif Rp 0 untuk segmen tanpa flag.

### 6.15 Sinkronisasi Tarif per Malam di Modal Reservasi (v1.14.0)

Sebelum v1.14.0 front office bisa melihat dua input tarif yang saling bertentangan. Sekarang:

1. Selama **Atur Harga per Malam** tertutup dan semua malam sama, input datar **Tarif per Malam (Rp)**
   tampil normal — satu sumber kebenaran.
2. Begitu panel per malam **dibuka**, atau malam-malamnya sudah berbeda, input datar **disembunyikan**
   dan diganti pil read-only **Tarif Kustom per Malam • Rata-rata Rp X/malam • N malam**. Nilai rata-rata
   tetap dikirim ke server lewat field tersembunyi `roomRate`, jadi kontrak `createBooking` tidak
   berubah.
3. Daftar **Malam 1**, **Malam 2**, … tetap satu-satunya tempat mengubah harga, dengan **Total Harga
   Kamar** yang ikut berubah langsung.
4. **Samakan semua malam** mengosongkan daftar per malam **dan** menutup panel, sehingga modal kembali
   rapi ke satu input tarif datar.

### 6.16 Ketentuan Menginap (House Rules) per Properti (v1.14.2)

**Arti & definisi**

- `properties.house_rules` (`JSONB`, nullable) — daftar teks ketentuan menginap milik satu properti,
  urut dari atas ke bawah. `null` berarti hotel belum pernah mengubah ketentuan, sehingga dipakai
  **enam ketentuan bawaan** di `src/lib/house-rules.ts` (`DEFAULT_HOUSE_RULES`). Konstrain
  `properties_house_rules_array_check` menjaga kolom ini selalu array (atau `null`).
- `properties.show_house_rules_on_confirmation` (`BOOLEAN NOT NULL DEFAULT false`) — satu-satunya
  saklar yang menentukan apakah **Konfirmasi Reservasi (PDF)** ikut mencetak blok ketentuan.
- `resolveHouseRules(rules)` — satu-satunya cara membaca daftar ini: memangkas spasi, membuang entri
  kosong, lalu memakai daftar kustom bila ada isinya atau `DEFAULT_HOUSE_RULES` bila tidak.

**Di dokumen mana daftar ini muncul**

| Dokumen | Sumber | Kapan tampil |
| --- | --- | --- |
| **Guest Registration Card** (cetak/PDF) | `resolveHouseRules(property.house_rules)` | Selalu, di bawah **KETENTUAN MENGINAP (HOUSE RULES)** |
| **Modal Tanda Tangan Check-In** | `SignatureSummary.houseRules` (dari Today/Folio) | Selalu, di dalam kotak **Ketentuan Menginap** yang bisa di-scroll |
| **Halaman QR publik `/sign/[token]`** | `get_signature_request()` → `house_rules` | Selalu, kotak yang sama dengan modal |
| **Konfirmasi Reservasi (PDF)** | `resolveHouseRules(property.house_rules)` | Hanya bila `show_house_rules_on_confirmation = true` |

**Alur UX editor (Settings → Profil Properti)**

1. Tab **Profil & Channel Manager** menampilkan kartu **Ketentuan Menginap (House Rules)** berisi daftar
   bernomor; isinya diinisialisasi dari `resolveHouseRules(property.house_rules)` sehingga properti baru
   langsung memperlihatkan enam ketentuan bawaan.
2. Setiap poin bisa diubah langsung di kotak teksnya. Tiga tombol kecil di bawah tiap poin: **naik**,
   **turun**, dan **hapus** (poin terakhir tidak bisa dihapus agar daftar tidak kosong).
3. **+ Tambah Poin** menambah baris baru (maksimal 20 poin, tiap poin maksimal 500 karakter).
4. **Reset ke Default** mengembalikan keenam ketentuan bawaan ke editor — belum tersimpan sampai
   **Simpan ketentuan menginap** ditekan.
5. Checkbox **Tampilkan juga di Konfirmasi Reservasi (PDF)** menyimpan `show_house_rules_on_confirmation`.
6. Tombol simpan memanggil `updateHouseRules()` (`settings.manage`), menulis `house_rules` dan
   `show_house_rules_on_confirmation`, lalu me-revalidate Settings, Today, Rooms, Finance, dan Reports.
   Role tanpa `settings.manage` melihat daftar dalam kondisi read-only.

**Pengaruh ke sistem & laporan**

- Semua dokumen tamu membaca **satu** sumber, jadi tidak ada lagi ketentuan yang berbeda antara kartu
  registrasi, kotak tanda tangan, dan halaman QR.
- Perubahan tidak menyentuh transaksi apa pun: tarif, pajak, folio, Night Audit, dan laporan tetap sama.
- Demo Mode: properti demo memakai `house_rules = null`, jadi enam ketentuan bawaan tampil di semua
  dokumen; editor tetap bisa dicoba tetapi read-only (`DEMO_MESSAGE`).

### 6.17 Malam Terkunci & Tarif Kustom di Edit Reservasi (v1.14.3)

**Malam mana yang terkunci**

Sebuah malam tidak boleh diubah harganya lagi bila memenuhi salah satu dari dua syarat:

1. `nightDate < properties.current_business_date` — malam itu sudah masuk tanggal buku yang ditutup.
2. Sudah ada baris `folio_charges` dengan `is_room_night_charge = true` dan `is_voided = false` untuk
   `reservation_id` + `business_date` tersebut — malam itu sudah diposting Night Audit.

Aturan ini hidup di satu tempat, `src/lib/nightly.ts` (`lockedNightDates`, `lockedNightSet`,
`mergeLockedNightRates`), dan dipakai oleh UI **dan** server action supaya keduanya tidak pernah
berbeda pendapat.

**Di layar Edit Reservasi (status `IN_HOUSE` maupun `CONFIRMED`)**

1. Baris pertama modal menampilkan peringatan **“N malam terkunci — sudah di-posting Night Audit atau
   masuk tanggal buku yang ditutup”** begitu ada malam terkunci.
2. Di daftar **Atur Harga per Malam**, setiap malam terkunci tampil sebagai input `disabled` dengan
   badge **Terkunci • Sudah di-posting**; header panel menampilkan pil **N terkunci**.
3. Hanya tanggal buku berjalan (bila belum diposting) dan malam berikutnya yang bisa diubah.
4. **Samakan semua malam** hanya menyeragamkan malam yang belum terkunci; malam terkunci tetap memakai
   harga tersimpan. Bila semua malam terkunci, tombol itu dinonaktifkan.
5. Input **Check-out** memakai `min` = malam terkunci terakhir + 1 hari, sehingga tanggal keluar tidak
   bisa memotong malam yang sudah diposting (server juga menolaknya dengan pesan yang jelas).

**Penegakan di server (`updateReservation`)**

- Server membaca sendiri daftar malam yang sudah diposting (bukan dari form), menandai malam terkunci,
  lalu **mengembalikan harga tersimpan** untuk setiap malam terkunci sebelum menghitung uang — payload
  form yang basi atau dimanipulasi tidak bisa menurunkan/menaikkan malam yang sudah ditutup.
- `room_total`, `service_charge`, `pb1`, dan `total_amount` dihitung ulang dari **gabungan** malam
  terkunci + malam yang diubah (`computeChargesFromTotal`), dan `room_rate` menjadi rata-ratanya.
- Menghapus malam terkunci (mis. memundurkan check-out) ditolak: *“Malam … sudah diposting atau masuk
  tanggal buku yang ditutup, jadi tidak dapat dihapus.”*
- Bila seluruh malam sudah diposting, perubahan tarif tetap ditolak dengan pesan v1.14.2
  *“Semua malam sudah diposting. Tarif tidak dapat diubah lagi.”* Koreksi dilakukan lewat **Void /
  Rebate** di folio.

**Satu input tarif saja**

Sejak v1.14.3, input datar **Tarif per Malam (Rp)** di Edit Reservasi disembunyikan dan diganti pil
read-only begitu **Atur Harga per Malam** dibuka **atau** malam-malamnya berbeda (termasuk saat mengedit
reservasi `IN_HOUSE`), persis seperti modal New Reservation sejak v1.14.0:

| Kondisi | Yang tampil |
| --- | --- |
| Per malam tertutup dan semua malam sama | Input **Tarif per Malam (Rp)** (editable) |
| Panel per malam dibuka atau malam berbeda | Pil **Tarif Kustom per Malam • Rata-rata Rp X/malam • N malam** + daftar malam |
| Semua malam terkunci | Pil **Tarif Terkunci • Rp X/malam** (read-only, tanpa input) |

Nilai rata-rata tetap dikirim lewat field tersembunyi `roomRate` **dan** daftar lengkap lewat field
tersembunyi `nightlyRates`, jadi kontrak `updateReservation` tidak berubah. Malam yang terkunci tidak
pernah membuat input datar tiba-tiba hilang di tengah pengetikan.

**Demo Mode** tetap read-only (`DEMO_MESSAGE`); daftar malam terkunci dihitung dari data demo sehingga
tampilan kunci tetap bisa dipertunjukkan tanpa menulis apa pun.

---

## 7. Occupancy Hari Ini & Daftar Sarapan Hari Ini

### 7.1 Arti & Definisi

- **Occupancy Hari Ini** = persentase kamar terjual untuk **malam** tanggal bisnis `D`,
  dibandingkan kamar yang bisa dijual (total kamar − `OUT_OF_ORDER`).
- **Daftar Sarapan Hari Ini** = tamu yang berhak sarapan pada pagi `D`, yaitu tamu yang
  menginap pada malam sebelumnya (`D − 1`).

### 7.2 Aturan Occupancy Hari Ini (Arrivals + In-House)

Occupancy memakai aturan yang sama dengan **Rooms → Forecast Ketersediaan / Hari**:

```
terjual(D)   = jumlah reservasi dengan status CONFIRMED atau IN_HOUSE
               dan check_in <= D dan check_out > D
sellable(D)  = total kamar − kamar OUT_OF_ORDER
occupancy(D) = terjual(D) / sellable(D) × 100
```

- **Departure dikecualikan** (`check_out = D`) walaupun tamu belum menekan Check-Out; kamar
  tersebut tidak menempati malam `D`.
- **Arrival ikut dihitung** (`check_in = D`) karena tamu menempati malam `D`.
- **In-House** (`check_in < D < check_out`) selalu dihitung.
- Penyebut memakai kamar sellable, bukan total kamar, sehingga Today Occupancy dan Forecast
  selalu identik untuk tanggal yang sama.

### 7.3 Aturan Daftar Sarapan Hari Ini (In-House + Departures)

```
sarapan(D) = reservasi dengan breakfast_pax > 0
             dan status IN_HOUSE atau CHECKED_OUT
             dan check_in < D dan check_out >= D
```

- **In-House** (`check_out > D`): tamu lanjut menginap.
- **Departure** (`check_out = D`, status `IN_HOUSE`): tamu berangkat hari ini.
- **Checked-Out** (`check_out = D`, status `CHECKED_OUT`): tamu sudah Check-Out pagi ini dan
  tetap boleh sarapan. Baris ini bertahan sampai Night Audit memajukan tanggal bisnis.
- **Arrival dikecualikan** (`check_in = D`) karena hak sarapannya mulai besok pagi (`D + 1`).
- `CANCELLED`, `NO_SHOW`, dan `CONFIRMED` (belum check-in) tidak pernah masuk daftar.

### 7.4 Alur UX

- Kartu **Okupansi Hari Ini** di Today menampilkan persentase, jumlah kamar terisi / sellable,
  dan progress bar.
- Panel **Daftar Sarapan Hari Ini** dapat dilipat dan menampilkan nomor kamar, nama tamu,
  kode meal plan, badge status, pax per baris, serta total pax.
- Badge status per baris: **In-House** (biru), **Departure** (kuning), **Checked-Out** (abu-abu).
  Mobile dan desktop memakai komponen yang sama sehingga badge selalu tampil di keduanya.

### 7.5 Relasi Data

- Sumber kebenaran: `reservations.check_in`, `reservations.check_out`,
  `reservations.status`, `reservations.breakfast_pax`, `rooms.status`, dan
  `properties.current_business_date`.
- Tidak ada tabel atau migrasi baru. Semua dihitung di `src/lib/selectors.ts`
  (`buildDashboard`) dan dirender oleh `src/app/(app)/dashboard/dashboard-client.tsx`.

### 7.6 Pengaruh ke Sistem & Laporan

- Today Occupancy dan Forecast tidak bisa berbeda lagi untuk tanggal yang sama.
- Kitchen menerima pax yang benar: tamu in-house ditambah keberangkatan, tanpa arrival.
- Tamu yang Check-Out lebih dulu tetap terhitung sampai Night Audit, sehingga sarapan tidak
  hilang dari daftar.

---

## 8. Laporan Housekeeping Performance (Revamp v1.10.4)

### 8.1 Arti & Definisi

Tab **Reports → Housekeeping Performance** adalah laporan **operasional**, bukan laporan komersial.
Isinya hanya pekerjaan housekeeping dan kesiapan kamar:

- **Produktivitas per staf** = berapa kamar yang diselesaikan tiap staf housekeeping pada rentang
  tanggal yang dipilih, plus porsi beban kerjanya.
- **Kesiapan kamar** = sebaran status kamar (`CLEAN`, `DIRTY`/`CLEANING`, `OUT_OF_ORDER`) per lantai
  atau per kategori kamar, beserta **% Siap Jual**.
- **OOO (Out of Order)** = kamar yang tidak bisa dijual karena kerusakan, beserta alasan terakhir dan
  frekuensi kejadiannya pada periode tersebut.

**Ringkasan per Segmen Pasar tidak lagi tampil di tab ini.** Segmen pasar dan pendapatan Nett adalah
milik laporan komersial (Occupancy, Revenue, OTA Receivables, Tax) dan tetap utuh di sana.

### 8.2 Kegunaan

- **Supervisor housekeeping** melihat siapa yang paling banyak menangani kamar dan siapa yang beban
  kerjanya paling ringan, sehingga pembagian tugas shift berikutnya lebih adil.
- **Bottleneck per lantai** langsung terlihat: lantai dengan `Dirty` tinggi dan `% Siap Jual` rendah
  adalah prioritas pemeriksaan.
- **Kerusakan kamar tidak hilang**: kamar OOO tetap tercatat dengan alasan dan frekuensinya, sehingga
  teknisi dan manajer bisa menagih perbaikan yang berulang.
- **Halaman tetap ringkas di mobile**: bila tidak ada OOO sama sekali, tabel kosong diganti satu
  banner hijau.

### 8.3 Alur UX

1. Buka **Reports**, pilih modul **5. Housekeeping Performance**, lalu tentukan rentang tanggal
   (preset `Hari Ini` / `7 Hari` / `30 Hari` / `Bulan Ini` atau input manual).
2. Kartu **Produktivitas per Staf Housekeeping** (atas) menampilkan `Staf`, `Kamar Dibersihkan`,
   `Kamar Diinspeksi`, dan `Porsi Beban Kerja` dengan progress bar ringkas. Urutan menurun berdasarkan
   jumlah kamar, dan baris **Total** ada di footer. Bila tidak ada log kebersihan pada rentang itu,
   kartu menampilkan pesan kosong, bukan tabel kosong.
3. Kartu **Kesiapan Kamar** (tengah) punya toggle segmented **`Per Lantai` | `Per Tipe`** di header.
   Kolomnya: `Lantai`/`Kategori`, `Total Kamar`, `Clean`, `Dirty`, `OOO`, dan `% Siap Jual` (progress
   bar: hijau ≥ 80%, biru 50–79%, merah < 50%). Baris **Total** menutup tabel.
4. Kartu **Ringkasan Kamar Out of Order (OOO)** (bawah) menampilkan `Kamar` (nomor + tipe),
   `Status Saat Ini` (`OOO` atau `Sudah Kembali Aktif`), `Alasan / Catatan Kendala`, dan
   `Frekuensi OOO`. Bila tidak ada kamar OOO pada periode itu, seluruh kartu diganti satu banner
   hijau `✓ Tidak ada kamar Out of Order pada periode ini`.
5. **Export CSV** dan **Cetak PDF** membawa blok yang sama (produktivitas, kesiapan per lantai, kesiapan
   per tipe, daftar OOO), sehingga angka di layar dan di dokumen tidak pernah berbeda.

### 8.4 Relasi Data

- Sumber kebenaran: `housekeeping_logs` (`started_at`, `completed_at`, `staff_id`, `room_id`, `notes`),
  `rooms` (`status`, `floor`, `room_type_id`, `ooo_reason`, `notes`), `room_types` (`name`), dan
  `staff` (`full_name`).
- Semua agregasi dihitung di `src/lib/selectors.ts` → `buildHousekeepingSummary(dataset, from, to)`
  dan dikirim ke UI sebagai `ReportData.housekeeping`. Tidak ada tabel, kolom, atau migrasi baru.
- Log disaring memakai tanggal kalender properti (`property.timezone`), sama seperti log kebersihan
  pada tabel detail.
- **Kamar Dibersihkan** = jumlah log dengan `completed_at` terisi (transisi kamar ke `CLEAN`).
  **Kamar Diinspeksi** tampil `0` karena `housekeeping_logs` belum menyimpan aksi inspeksi terpisah;
  kolom tetap ditampilkan agar konsisten saat aksi inspeksi ditambahkan.
- **Kesiapan kamar** membaca status kamar saat ini: `CLEAN` = clean, `DIRTY` + `CLEANING` = dirty,
  `OUT_OF_ORDER` = OOO, sisanya (`OCCUPIED`) dihitung sebagai kamar terjual.
  `% Siap Jual = clean / (total kamar − OOO)`.
- **OOO** menggabungkan kamar yang statusnya `OUT_OF_ORDER` sekarang dengan kamar yang punya log
  kebersihan pada periode itu yang catatannya memuat `OOO` / `out of order`. Alasan diambil dari log
  terbaru, lalu `rooms.ooo_reason`, lalu `rooms.notes`.

### 8.5 Pengaruh ke Sistem & Laporan

- **Revenue, Occupancy, OTA Receivables, dan Tax tidak berubah.** Ringkasan per Segmen Pasar tetap
  tampil di keempat tab komersial itu (layar, print, dan CSV).
- **Tab Housekeeping tidak lagi mengirim `segmentSummary`**, sehingga kartu segmen pasar, blok print,
  dan blok CSV segmen hilang dari modul ini saja.
- **Angka OOO** pada KPI (`OOO rooms`) dan pada kartu OOO memakai definisi berbeda yang disengaja: KPI
  menghitung kamar yang statusnya OOO **saat ini**, kartu menghitung kamar OOO saat ini **plus**
  kejadian OOO pada periode terpilih.
- **Tidak ada perubahan izin**: tab ini tetap butuh izin modul `reports`, dan `Export CSV` tetap butuh
  `reports.export`.

---

## Lampiran A — Matriks Izin yang Sering Dipakai

| Aksi | Izin |
| --- | --- |
| Buat reservasi, check-in/out, folio cashiering, pindah kamar, edit reservasi, move folio | `fo.actions` (atau `today`) |
| Tambah tagihan / catat pembayaran | `fo.actions` atau `finance` |
| Verifikasi shift, settle OTA receivable | `finance.verify` atau `finance` |
| Jalankan Night Audit | `night_audit` |
| Kelola rate plan, meal plan, segmen, pajak, kamar (tambah/ubah/hapus), role | `settings.manage` |
| Tugaskan staf ke beberapa cabang sekaligus (Assign Cabang) | `settings.manage` di setiap cabang tujuan |
| Tambah staf, ubah role staf, aktif/nonaktifkan staf (properti aktif) | `settings.manage` |
| Force Check-Out & blacklist | `is_system_owner` atau `settings.manage` |
| Edit nama lengkap & ubah password **akun sendiri** (menu profil header) | Cukup terautentikasi — RPC hanya menerima `auth.uid()` |

## Lampiran B — Berkas Kunci

| Kebutuhan | Berkas |
| --- | --- |
| Skema & RLS | `supabase/migrations/0001_init.sql` … `0026_cashier_shift_sop.sql` |
| Sumber booking terstandar (v1.13.2) | `src/lib/booking-sources.ts` (`BOOKING_SOURCES`, `formatBookingSource`, `OTA_PRESETS`), migrasi `0022_booking_sources.sql` |
| Daftar properti & switcher (v1.12) | `src/lib/properties.ts`, `src/app/actions/property.ts`, `src/components/shell/property-switcher.tsx` |
| Helper service role (server-only) | `src/lib/supabase/admin.ts` (`requireSupabaseAdminClient`, `findAuthUserByEmail`, `ensureAuthAccount`) |
| Daftar tim properti aktif | `src/lib/team.ts` (`getPropertyTeam`) |
| Cabang yang dapat dikelola + peran per cabang (v1.12.1) | `src/lib/properties.ts` (`getManageableProperties`), RPC `list_manageable_properties()` |
| CRUD kamar di Settings (v1.12.1) | `src/app/actions/settings.ts` (`updateRoom`, `deleteRoom`), `RoomSection` di `src/app/(app)/settings/settings-client.tsx` |
| Assign Cabang staf (v1.12.1) | `src/app/actions/settings.ts` (`createStaffMember`, `saveStaffBranches`), `BranchAssignmentFields` di `src/app/(app)/settings/settings-client.tsx` |
| Menu profil header + modal Edit Profil / Ubah Password (v1.12.2) | `src/components/shell/profile-menu.tsx`, `src/app/actions/profile.ts`, RPC `update_my_profile()` |
| Segmen pasar dinamis & tarif Rp 0 (v1.14.0) | `src/lib/segments.ts` (`fallbackMarketSegments`, `resolveMarketSegments`, `activeMarketSegments`, `allowsZeroRate`, `segmentLabel`), `src/app/actions/settings.ts` (`createMarketSegment`, `updateMarketSegment`, `deleteMarketSegment`), migrasi `0023_repeater_sig_segments_void_rebate.sql` (`market_segments`, `segment_allows_zero_rate()`) |
| Tamu repeater & TTD tersimpan (v1.14.0) | `src/app/actions/signature.ts` (`getRepeaterSignature`, `reuseCheckInSignature`), `src/components/reservations/checkin-signature-modal.tsx`, RPC `get_guest_latest_signature()` |
| Folio Void & Rebate (v1.14.0) | `src/app/actions/bookings.ts` (`voidFolioCharge`, `rebateFolioCharge`), `src/app/(app)/reservations/[id]/folio-client.tsx`, `src/lib/folio.ts` (`chargesTotalOfRows`), RPC `void_folio_charge()` / `rebate_folio_charge()` |
| Scan KTP/Paspor AI (v1.14.1) | `src/app/api/ocr/ktp/route.ts` (auth, `NO_API_KEY`, antrean model, timeout 7 s/model & 20 s total, sanitasi JSON), `src/lib/ktp-ai.ts` (`DEFAULT_KTP_MODELS`, `ktpModelQueue`, `KTP_AI_PROMPT`, `parseKtpAiContent`, `normalizeKtpAiData`) |
| Kompresi & fallback OCR di klien (v1.14.1) | `src/lib/ktp-ai-client.ts` (`compressForAiScan` 1024 px/0.75, `requestAiKtpScan`), `src/components/reservations/ktp-scanner.tsx` (AI → `tesseract.js`), `src/lib/ktp-ocr.ts` (tidak berubah) |
| Ketentuan menginap per properti (v1.14.2) | `src/lib/house-rules.ts` (`DEFAULT_HOUSE_RULES`, `sanitizeHouseRules`, `resolveHouseRules`), `src/app/actions/settings.ts` (`updateHouseRules`), `HouseRulesSection` di `src/app/(app)/settings/settings-client.tsx`, migrasi `0024_custom_house_rules.sql` (`properties.house_rules`, `properties.show_house_rules_on_confirmation`, `get_signature_request()`) |
| Sinkronisasi ketentuan ke dokumen tamu (v1.14.2) | `src/app/(app)/reservations/[id]/registration-card-sheet.tsx`, `src/components/signatures/registration-card-summary.tsx`, `src/app/sign/[token]/page.tsx`, `src/app/(app)/reservations/[id]/reservation-confirmation-sheet.tsx` |
| Top bar desktop tanpa tombol booking ganda (v1.14.2) | `src/components/shell/desktop-shell.tsx` (`DesktopTopbar`), `src/app/(app)/layout.tsx`; tombol `+ Walk-in / Booking` di header Today (`src/app/(app)/dashboard/dashboard-client.tsx`) tidak berubah |
| Harga per malam & helper tarif malam (v1.13) | `src/lib/nightly.ts`, `src/components/reservations/nightly-rate-editor.tsx` |
| Posting tarif per malam di Night Audit (v1.14.3) | migrasi `0025_nightly_rate_posting.sql` (`reservation_night_rate()`, `run_night_audit()`, `run_auto_night_audit_for_property()`) |
| Malam terkunci di Edit Reservasi (v1.14.3) | `src/lib/nightly.ts` (`lockedNightDates`, `lockedNightSet`, `mergeLockedNightRates`), `src/components/reservations/edit-reservation-sheet.tsx`, `src/components/reservations/nightly-rate-editor.tsx`, `src/app/actions/reservation-admin.ts` (`updateReservation`), `src/app/(app)/reservations/[id]/folio-client.tsx` (`postedNightDates`) |
| Kerahasiaan tarif OTA (v1.13) | `src/lib/ota.ts` (`isOtaReservation`, `OTA_RATE_LABEL`) |
| Konfirmasi Reservasi (PDF) & teks Kirim Bill WA (v1.13) | `src/app/(app)/reservations/[id]/reservation-confirmation-sheet.tsx`, `src/lib/receipt.ts` |
| Opsi zona waktu Indonesia + label mode Night Audit (v1.13.1) | `src/lib/timezones.ts` (`TIMEZONE_OPTIONS`, `NIGHT_AUDIT_MODE_OPTIONS`, `nightAuditModeLabel`) |
| Auto-catch-up Night Audit di loader aplikasi (v1.13.1) | `src/lib/night-audit.ts` (`ensureAutoNightAudit`), `src/app/(app)/layout.tsx`, RPC `ensure_auto_night_audit()` |
| RPC rollover otomatis (v1.13.1) | `run_auto_night_audit_for_property()`, `run_due_auto_night_audits()` di migrasi `0021` |
| Indikator mode di layar Night Audit (v1.13.1) | `src/app/(app)/finance/night-audit-panel.tsx`, `src/lib/selectors.ts` (`buildFinance` → `nightAuditMode`) |
| Header mobile & topbar desktop | `src/components/shell/app-header.tsx`, `src/components/shell/desktop-shell.tsx`, `src/app/(app)/layout.tsx` |
| Helper modifier rate plan | `src/lib/rates.ts` |
| Perhitungan pajak & service | `src/lib/charges.ts` |
| Selector laporan & folio | `src/lib/selectors.ts` |
| Laporan & analisis (5 modul, termasuk Housekeeping v1.10.4) | `src/app/(app)/reports/page.tsx`, `src/app/(app)/reports/reports-client.tsx` |
| Server action booking | `src/app/actions/bookings.ts` |
| Server action edit reservasi & pindah kamar | `src/app/actions/reservation-admin.ts` |
| Server action settings | `src/app/actions/settings.ts` |
| Mesin harga langganan (paket, add-on, rekomendasi) | `src/lib/billing.ts` |
| Registrasi partner + login | `src/app/register/page.tsx`, `src/components/auth/register-form.tsx`, `src/app/actions/auth.ts` |
| Gerbang langganan partner | `src/app/(app)/layout.tsx`, `src/components/billing/subscription-gate.tsx` |
| Konsol Pemilik Sistem & "+ Tambah Hotel Partner" | `src/app/admin/page.tsx`, `src/app/admin/admin-client.tsx`, `src/app/actions/platform.ts`, `src/lib/platform-admin.ts` |
| Modal reservasi baru | `src/components/reservations/reservation-modal.tsx` |
| Sheet edit reservasi | `src/components/reservations/edit-reservation-sheet.tsx` |
| Folio & invoice | `src/app/(app)/reservations/[id]/` |
| Registration Card (TTD digital + house rules properti) | `src/app/(app)/reservations/[id]/registration-card-sheet.tsx` |
| Cashier Shift Report (Income Audit, print + CSV) | `src/components/finance/shift-report-sheet.tsx`, `src/lib/shift-report-csv.ts` |
| Mid-shift cash drop (v1.15.0) | `src/components/finance/cash-drop-sheet.tsx` (`CashDropSheet`, `CashDropList`), `recordCashDrop` di `src/app/actions/finance.ts`, tabel `shift_cash_drops` (migrasi `0026`) |
| City Ledger & Refund (v1.15.0) | `src/app/(app)/reservations/[id]/folio-client.tsx` (`PAYMENT_METHODS`, `REFUND_METHODS`, toggle **Catat Refund**), `recordPayment` di `src/app/actions/bookings.ts`, `src/lib/folio.ts` (`PaymentLike`, `creditTotals`) |
| Close Shift SOP & checklist (v1.15.0) | `src/components/finance/close-shift-sheet.tsx`, `closeShift` di `src/app/actions/finance.ts`, `SHIFT_CLOSING_CHECKLIST` di `src/lib/shift.ts` |
| Sales Summary & Cashier Summary per shift (v1.15.0) | `ShiftSalesSummaryDocument` / `ShiftCashierSummaryDocument` di `src/components/finance/shift-report-sheet.tsx`, `buildShiftSalesSummary` di `src/lib/shift.ts` |
| EOD Bundle (v1.15.0) | `src/components/finance/eod-bundle-sheet.tsx`, `buildEodBundle` di `src/lib/shift.ts`, `getEodBundle` di `src/lib/data.ts`, `getEodBundleAction` di `src/app/actions/finance.ts`, CSS print `#eod-bundle-print` di `src/app/globals.css` |
| Loader & server action report shift | `src/lib/data.ts` (`getShiftReport`), `src/app/actions/finance.ts` (`getShiftReportAction`) |
| CSS print dokumen (`@media print`) | `src/app/globals.css` |
| Today dashboard & tab deep link | `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/dashboard/dashboard-client.tsx` |
| Toast notifikasi (Check-Out) | `src/components/ui/toast.tsx` |

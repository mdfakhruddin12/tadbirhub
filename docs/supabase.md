# Sambung TadbirHub ke Supabase (akaun & data dalam talian)

Tanpa Supabase, TadbirHub berjalan sebagai **demo tempatan**: akaun dan data hanya disimpan dalam pelayar itu. Dengan Supabase, pengguna boleh mendaftar dan log masuk dari mana-mana peranti, dan semua guru sekolah berkongsi data yang sama.

## Fail berkaitan

| Fail | Kegunaan |
|---|---|
| `supabase/migrations/0001_accounts_and_school_data.sql` | Jadual, peraturan keselamatan (RLS) dan fungsi pelayan |
| `js/config.js` | URL projek dan *anon key*. Jika kosong, demo tempatan digunakan. |
| `js/cloud.js` | Log masuk Supabase dan penyegerakan data |

## Langkah

1. **Cipta projek** di <https://supabase.com/dashboard>. Pilih rantau *Southeast Asia (Singapore)*.
2. **Jalankan migrasi:** buka **SQL Editor**, tampal kandungan fail `0001_accounts_and_school_data.sql`, kemudian tekan *Run*. Langkah ini juga boleh dibuat oleh Claude melalui penyambung Supabase.
3. **Tetapan Auth** (*Authentication → Sign In / Providers → Email*):
   - Aktifkan **Email**.
   - **Confirm email**: dihidupkan untuk penggunaan sebenar. Matikan sementara jika mahu menguji dengan cepat.
   - **Site URL** dan **Redirect URLs** (*Authentication → URL Configuration*): tambah `http://127.0.0.1:5500/index.html` dan alamat hosting, contohnya `https://NAMA.github.io/tadbirhub/index.html`.
4. **Salin kunci** dari *Project Settings → API*: **Project URL** dan **anon public key**. Masukkan kedua-duanya dalam `js/config.js`. Kunci *anon* memang untuk didedahkan; akses data dikawal oleh RLS. **Jangan** sekali-kali letak kunci `service_role` dalam laman ini.
5. Muat semula laman. Butang demo hilang dan pautan **Lupa kata laluan?** muncul. Ini menunjukkan laman sedang guna Supabase.

## Cara ia berfungsi

- **Daftar sekolah:** akaun Guru Besar / Pengetua dicipta. Sekolah dan profil dibuat oleh fungsi `complete_signup()` selepas log masuk pertama, iaitu selepas e-mel disahkan.
- **Sertai sekolah:** guru masukkan kod sekolah. Fungsi `school_by_code()` memaparkan nama guru untuk dipilih.
- **Peranan:**
  - Hanya Guru Besar / Pengetua boleh menukar peranan, memautkan guru dan menyahaktifkan akaun.
  - Pengurus Jadual hanya boleh dilantik atau dibatalkan melalui fungsi `appoint_pj`, `revoke_pj` dan `change_pj`.
- **Data:**
  - `school_data`: data jadual sekolah, iaitu guru, kelas, jadual, kehadiran dan relief. Hanya pentadbir dan Pengurus Jadual boleh menulis.
  - `rph`: guru hanya menulis RPH sendiri dengan status `draf` atau `hantar`. Hanya pentadbir boleh menetapkan `disemak` atau `pembetulan`. RPH yang sudah disemak dikunci.
  - `rpt`, `gc_submissions`: ahli sekolah.
- **Kata laluan:** pentadbir tidak nampak kata laluan pengguna. Butang *Hantar pautan kata laluan* menghantar e-mel tetapan semula.
- Dalam mod Supabase, pentadbir tidak mencipta akaun untuk orang lain. Guru mendaftar sendiri dengan kod sekolah.

## Jadual PPKI

- Migrasi `0002_ppki.sql`: jadual `ppki_data` (satu baris setiap sekolah) dan medan PPKI dalam `profiles`.
- **Boleh buka:** Guru Besar / Pengetua, GPK Pendidikan Khas, guru yang ditanda PPKI.
- **Boleh ubah:** GPK Pendidikan Khas dan seorang **Penyelaras Jadual PPKI** sahaja. Guru Besar / Pengetua dan guru PPKI lain hanya melihat (migrasi `0003_ppki_gpk_only.sql`).
- **Urus pasukan:** GPK Pendidikan Khas sahaja, dalam tab *Pasukan PPKI*, melalui fungsi `set_ppki_member`, `set_ppki_incharge` dan `clear_ppki_incharge`.
- **Relief:** tandakan *Guru PPKI* dan *Kelas PPKI* dalam Data sekolah. Relief PPKI hanya diberi kepada guru PPKI, dan guru PPKI tidak diberi relief perdana.
- **Data lama KP27:** buka Jadual PPKI sebagai GPK Pendidikan Khas atau Penyelaras, kemudian *Import Sandaran (JSON)* sekali.

## Permohonan cuti dan kelulusan

- **Guru** memohon cuti di *Permohonan cuti* (fungsi `submit_leave`, kerana guru tidak boleh menulis `school_data`). Permohonan yang belum diproses boleh dibatalkan (`cancel_leave`).
- **Pengurus Jadual** masih boleh merekod ketidakhadiran di *Kehadiran*; rekod itu juga menunggu kelulusan. Rekod oleh **Pentadbir** (Guru Besar / Pengetua / GPK) terus diluluskan.
- **Pentadbir** meluluskan atau menolak (dengan sebab) di *Kehadiran*. Papan pemuka dan halaman Relief memaparkan jumlah yang menunggu.
- Relief hanya dikira daripada ketidakhadiran yang **diluluskan**. Guru yang permohonannya masih menunggu tidak dicadangkan sebagai guru ganti.
- Pelayan menguatkuasakannya (migrasi `0006_leave_approval.sql`, pencetus `school_data_absence_guard`): hanya Pentadbir boleh meluluskan; permohonan guru yang belum diproses tidak hilang walaupun orang lain menyimpan salinan lama; kelulusan kekal jika Pengurus Jadual menyimpan salinan lama.
- Migrasi `0004` / `0005` (kelulusan relief) telah digantikan oleh `0006`.
- Rekod lama (sebelum ciri ini) dikira sudah diluluskan.

## Had semasa (fasa 1)

- `school_data` disimpan sebagai satu dokumen. Jika dua pentadbir mengubah data pada masa yang sama, simpanan terakhir menang. Muat semula laman untuk melihat perubahan orang lain, kerana tiada kemas kini masa nyata lagi.
- Pentadbir memuatkan **semua** RPH sekolah semasa log masuk. Untuk sekolah besar, fasa 2 akan memuatkan RPH ikut minggu sahaja.
- Akaun demo (pengetua@demo.sekolah dan lain-lain) hanya wujud dalam demo tempatan.

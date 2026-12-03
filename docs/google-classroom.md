# Sambung Jadual Pintar ke Google Classroom

Panduan ini untuk pentadbir atau juruteknik sekolah. Ia perlu dibuat **sekali sahaja**.

## Cara ia berfungsi

1. Guru menekan **Hantar ke Classroom (JPN)** pada halaman *RPH saya* atau *RPT*.
2. Laman menyediakan fail RPH mingguan (atau RPT) sebagai PDF atau Google Docs dalam **Google Drive guru sendiri**.
3. Laman mencari kelas JPN dan memilih tugasan yang betul (contoh: tugasan bernama "RPH Minggu 12" dipilih untuk minggu 12).
4. Guru menekan **Buka tugasan**, kemudian **+ Tambah atau buat → Google Drive**, memilih fail itu dan menekan **Serahkan**.
5. Guru kembali ke laman dan menekan **Semak penyerahan**. Laman membaca status dari Classroom dan merekod **Dihantar ke JPN**. Pentadbir boleh melihatnya dalam *Laporan RPH*.

Mengapa guru perlu menekan **Serahkan** sendiri? Google hanya membenarkan aplikasi yang **mencipta** tugasan untuk melampirkan fail dan menyerahkannya. Tugasan dicipta oleh JPN, jadi langkah ini mesti dibuat oleh guru di Classroom.

## Cuba dahulu tanpa Google

Buka **Tetapan → Google Classroom**, pilih **Simulasi**, kemudian simpan. Semua langkah boleh dicuba tanpa menghantar apa-apa ke Google.

## 1. Cipta projek Google Cloud

1. Buka <https://console.cloud.google.com/> dan log masuk. Guna akaun sekolah atau akaun pentadbir.
2. Cipta projek baharu, contohnya `jadual-pintar-sekolah`.
3. Pergi ke **APIs & Services → Library**. Aktifkan **Google Classroom API** dan **Google Drive API**.

## 2. Skrin kebenaran (OAuth consent screen)

1. **APIs & Services → OAuth consent screen**, atau **Google Auth Platform → Branding**.
2. Jenis pengguna:
   - **Internal** jika projek dicipta dalam Google Workspace yang sama dengan akaun guru. Ini tidak memerlukan semakan Google.
   - **External** jika tidak.
3. Isi nama aplikasi dan e-mel sokongan.
4. Pada **Data access / Scopes**, tambah tiga skop ini:
   - `https://www.googleapis.com/auth/drive.file`: hanya fail yang dicipta oleh laman ini.
   - `https://www.googleapis.com/auth/classroom.courses.readonly`
   - `https://www.googleapis.com/auth/classroom.coursework.me.readonly`
5. Jika **External** dan masih dalam mod *Testing*, tambah e-mel setiap guru di bawah **Test users**. Had ialah 100 orang. Untuk semua guru tanpa had, hantar aplikasi untuk *verification* Google.

## 3. Cipta Client ID

1. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Jenis: **Web application**.
3. Dalam **Authorized JavaScript origins**, tambah alamat laman ini:
   - Untuk ujian di komputer: `http://localhost:5500` dan `http://127.0.0.1:5500`
   - Selepas dihoskan: contohnya `https://namasekolah.github.io`
4. Tiada *redirect URI* diperlukan.
5. Salin **Client ID**. Bentuknya seperti `123…-abc.apps.googleusercontent.com`.

## 4. Akaun DELIMa (@moe-dl.edu.my)

Akaun DELIMa diurus oleh pentadbir Google Workspace KPM. Mereka mungkin menyekat aplikasi pihak ketiga yang belum diluluskan. Sebelum guru mula, minta JPN atau PPD supaya Client ID di atas dibenarkan (*App access control → Trusted*). Jika disekat, guru akan melihat mesej "Access blocked" semasa log masuk.

## 5. Tetapan dalam Jadual Pintar

Buka **Tetapan → Google Classroom (penghantaran ke JPN)**:

| Medan | Isi |
|---|---|
| Sambungan | Google Classroom sebenar |
| OAuth Client ID | Client ID dari langkah 3 |
| Format fail | PDF (disyorkan) atau Google Docs |
| Kelas | Tekan **Pilih kelas dari Classroom**. Anda mesti ahli kelas JPN itu. Atau tampal ID kelas, atau biarkan kosong supaya guru pilih sendiri. |
| Tugasan RPH | Biarkan "pilih setiap minggu" jika JPN buat tugasan baharu setiap minggu. Tekan **Pilih tugasan tetap** jika hanya ada satu tugasan. |
| Tugasan RPT | Sama seperti di atas |
| Hanya RPH yang disemak | Jika ditanda, hanya RPH yang sudah disahkan pentadbir dimasukkan |

**Petua untuk JPN:** namakan tugasan dengan nombor minggu, contohnya "RPH Minggu 12". Laman akan memilih tugasan yang betul secara automatik.

## Perkara yang perlu ditanya kepada JPN

1. Adakah setiap guru dijemput sebagai *pelajar* dalam kelas JPN, atau sekolah menghantar dengan satu akaun?
2. Adakah tugasan baharu setiap minggu, atau satu tugasan sepanjang tahun?
3. Format apa yang dikehendaki: PDF, Google Docs atau templat khas?
4. Akaun DELIMa atau Gmail?

## Had semasa (demo tempatan)

- Rekod "Dihantar ke JPN" disimpan dalam pelayar ini sahaja, sama seperti data lain dalam demo.
- Jika JPN bersetuju supaya tugasan dicipta oleh Jadual Pintar sendiri, laman boleh menyerahkan secara automatik tanpa guru membuka Classroom. Ini memerlukan pelayan (contohnya Supabase).

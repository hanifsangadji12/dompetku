# DompetKu 3.5

Frontend keluarga dengan JavaScript murni, diterbitkan dari cabang main melalui Vercel.

## Konfigurasi

Impor repositori ini sebagai proyek Vercel dengan preset Other, direktori akar repositori dan keluaran public. Tidak ada dependensi atau proses build. Tambahkan variabel produksi APPS_SCRIPT_URL berisi URL Web App Google Apps Script yang berakhir /exec. Terbitkan ulang setelah mengganti variabel.

Browser hanya mengirim JSON ke /api/dompet. Fungsi Vercel meneruskan operasi login dan api ke Apps Script, tanpa menyimpan transaksi. Backend mengatur PIN, sesi, validasi, saldo, fitur bersama dan dua spreadsheet terpisah.

Jangan masukkan PIN, kode aktivasi, kunci, ID spreadsheet atau isi buku ke repositori. Gunakan kode sekali pakai AKTIVASI_NURUL dan AKTIVASI_ISTRI dari Script Properties saat pertama menyiapkan masing-masing profil.

-- =========================================================================
-- MIGRASI: PENYESUAIAN KOLOM DAN INDEKS BARCODE (EAN-13)
-- TOKO: SUPARMAN PERKAKAS
-- =========================================================================

-- 1. Tambahkan kolom barcode pada tabel produk jika belum ada
ALTER TABLE public.produk
ADD COLUMN IF NOT EXISTS barcode VARCHAR(13);

-- 2. Buat unique index untuk kolom barcode (mengabaikan nilai NULL)
CREATE UNIQUE INDEX IF NOT EXISTS produk_barcode_unique
ON public.produk (barcode)
WHERE barcode IS NOT NULL;

-- 3. Beri indeks pencarian btree untuk performa scan cepat scanner
CREATE INDEX IF NOT EXISTS idx_produk_barcode_lookup
ON public.produk (barcode);

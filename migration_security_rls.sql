-- ==============================================================================
-- SISTEM KEAMANAN & PENCEGAHAN SERANGAN SIBER (DATABASE HARDENING)
-- Aplikasi: Suparman Perkakas (Karsa Kasir)
-- 
-- Fitur Keamanan Database:
-- 1. Row Level Security (RLS) pada seluruh tabel publik
-- 2. Kebijakan Akses (Policies) untuk peran authenticated & anon
-- 3. Proteksi Search-Path Hijacking pada fungsi SECURITY DEFINER (CWE-426)
-- 4. Audit Trail & Integritas Data Transaksi
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. AKTIFKAN ROW LEVEL SECURITY (RLS) PADA SEMUA TABEL
-- ------------------------------------------------------------------------------

ALTER TABLE IF EXISTS public.kategori ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.produk ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.detail_transaksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.riwayat_stok ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pelanggan ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pemasok ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.pembelian ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.detail_pembelian ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 2. HAPUS KEBIJAKAN LAMA JIKA ADA (IDEMPOTEN)
-- ------------------------------------------------------------------------------

DROP POLICY IF EXISTS "kategori_select_policy" ON public.kategori;
DROP POLICY IF EXISTS "kategori_write_policy" ON public.kategori;

DROP POLICY IF EXISTS "produk_select_policy" ON public.produk;
DROP POLICY IF EXISTS "produk_insert_policy" ON public.produk;
DROP POLICY IF EXISTS "produk_update_policy" ON public.produk;
DROP POLICY IF EXISTS "produk_delete_policy" ON public.produk;

DROP POLICY IF EXISTS "transaksi_select_policy" ON public.transaksi;
DROP POLICY IF EXISTS "transaksi_insert_policy" ON public.transaksi;
DROP POLICY IF EXISTS "transaksi_update_policy" ON public.transaksi;

DROP POLICY IF EXISTS "detail_transaksi_select_policy" ON public.detail_transaksi;
DROP POLICY IF EXISTS "detail_transaksi_insert_policy" ON public.detail_transaksi;

DROP POLICY IF EXISTS "riwayat_stok_select_policy" ON public.riwayat_stok;
DROP POLICY IF EXISTS "riwayat_stok_insert_policy" ON public.riwayat_stok;

DROP POLICY IF EXISTS "pelanggan_select_policy" ON public.pelanggan;
DROP POLICY IF EXISTS "pelanggan_write_policy" ON public.pelanggan;

DROP POLICY IF EXISTS "pemasok_select_policy" ON public.pemasok;
DROP POLICY IF EXISTS "pemasok_write_policy" ON public.pemasok;

-- ------------------------------------------------------------------------------
-- 3. DEFINISI KEBIJAKAN RLS (POLICIES)
-- ------------------------------------------------------------------------------

-- A. TABEL: kategori
-- Siapapun dapat membaca daftar kategori untuk katalog kasir
CREATE POLICY "kategori_select_policy" ON public.kategori
    FOR SELECT USING (true);

-- Hanya pengguna yang telah login (authenticated) yang dapat memodifikasi kategori
CREATE POLICY "kategori_write_policy" ON public.kategori
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- B. TABEL: produk
-- Siapapun dapat melihat katalog produk aktif
CREATE POLICY "produk_select_policy" ON public.produk
    FOR SELECT USING (true);

-- Hanya kasir/admin login yang dapat menambah, mengubah, atau menghapus produk
CREATE POLICY "produk_insert_policy" ON public.produk
    FOR INSERT TO authenticated
    WITH CHECK (
        length(trim(nama_produk)) > 0 AND
        harga_modal >= 0 AND
        harga_jual >= 0 AND
        stok >= 0
    );

CREATE POLICY "produk_update_policy" ON public.produk
    FOR UPDATE TO authenticated
    USING (true)
    WITH CHECK (
        harga_modal >= 0 AND
        harga_jual >= 0 AND
        stok >= 0
    );

CREATE POLICY "produk_delete_policy" ON public.produk
    FOR DELETE TO authenticated
    USING (true);

-- C. TABEL: transaksi
-- Pengguna authenticated dapat membaca seluruh transaksi kasir
CREATE POLICY "transaksi_select_policy" ON public.transaksi
    FOR SELECT USING (true);

CREATE POLICY "transaksi_insert_policy" ON public.transaksi
    FOR INSERT TO authenticated
    WITH CHECK (
        total_harga >= 0 AND
        subtotal >= 0 AND
        diskon >= 0 AND
        ppn >= 0
    );

CREATE POLICY "transaksi_update_policy" ON public.transaksi
    FOR UPDATE TO authenticated
    USING (true)
    WITH CHECK (
        status_transaksi IN ('Selesai', 'Dibatalkan', 'Pending', 'Batal')
    );

-- D. TABEL: detail_transaksi
CREATE POLICY "detail_transaksi_select_policy" ON public.detail_transaksi
    FOR SELECT USING (true);

CREATE POLICY "detail_transaksi_insert_policy" ON public.detail_transaksi
    FOR INSERT TO authenticated
    WITH CHECK (
        jumlah > 0 AND
        harga_satuan >= 0 AND
        subtotal >= 0
    );

-- E. TABEL: riwayat_stok (Audit trail keluar-masuk stok)
CREATE POLICY "riwayat_stok_select_policy" ON public.riwayat_stok
    FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "riwayat_stok_insert_policy" ON public.riwayat_stok
    FOR INSERT TO authenticated
    WITH CHECK (true);

-- F. TABEL: pelanggan & pemasok
CREATE POLICY "pelanggan_select_policy" ON public.pelanggan
    FOR SELECT USING (true);

CREATE POLICY "pelanggan_write_policy" ON public.pelanggan
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

CREATE POLICY "pemasok_select_policy" ON public.pemasok
    FOR SELECT USING (true);

CREATE POLICY "pemasok_write_policy" ON public.pemasok
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- ------------------------------------------------------------------------------
-- 4. HARDENING FUNGSI STORED PROCEDURES (ANTI SEARCH_PATH INJECTION / CWE-426)
-- ------------------------------------------------------------------------------

-- Pastikan seluruh fungsi SECURITY DEFINER mengunci search_path ke 'public, pg_temp'
-- untuk mencegah pembajakan hak akses skema pengguna
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc p 
        JOIN pg_namespace n ON p.pronamespace = n.oid 
        WHERE n.nspname = 'public' AND p.proname = 'proses_transaksi_kasir'
    ) THEN
        ALTER FUNCTION public.proses_transaksi_kasir(JSONB) SET search_path = public, pg_temp;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_proc p 
        JOIN pg_namespace n ON p.pronamespace = n.oid 
        WHERE n.nspname = 'public' AND p.proname = 'batalkan_transaksi'
    ) THEN
        ALTER FUNCTION public.batalkan_transaksi(VARCHAR, TEXT) SET search_path = public, pg_temp;
    END IF;

    IF EXISTS (
        SELECT 1 FROM pg_proc p 
        JOIN pg_namespace n ON p.pronamespace = n.oid 
        WHERE n.nspname = 'public' AND p.proname = 'proses_pembelian_barang'
    ) THEN
        ALTER FUNCTION public.proses_pembelian_barang(JSONB) SET search_path = public, pg_temp;
    END IF;
END $$;

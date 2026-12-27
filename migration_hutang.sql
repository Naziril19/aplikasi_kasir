-- ==============================================================================
-- MIGRATION: STATUS 'Belum Lunas' & PELUNASAN HUTANG
-- Aplikasi: Suparman Perkakas (Karsa Kasir)
-- ==============================================================================

-- 1. Perbarui constraint status_transaksi agar mendukung 'Belum Lunas'
ALTER TABLE public.transaksi
DROP CONSTRAINT IF EXISTS transaksi_status_transaksi_check;

ALTER TABLE public.transaksi
ADD CONSTRAINT transaksi_status_transaksi_check
CHECK (status_transaksi IN ('Selesai', 'Belum Lunas', 'Dibatalkan', 'Batal'));

-- 2. Perbarui kebijakan RLS UPDATE pada tabel transaksi agar mengizinkan 'Belum Lunas'
DROP POLICY IF EXISTS "transaksi_update_policy" ON public.transaksi;

CREATE POLICY "transaksi_update_policy" ON public.transaksi
    FOR UPDATE TO authenticated
    USING (true)
    WITH CHECK (
        status_transaksi IN ('Selesai', 'Belum Lunas', 'Dibatalkan', 'Pending', 'Batal')
    );

-- 3. Perbarui stored procedure proses_transaksi_kasir agar transaksi Hutang
--    otomatis berstatus 'Belum Lunas' (bukan langsung 'Selesai')
CREATE OR REPLACE FUNCTION public.proses_transaksi_kasir(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_id_transaksi VARCHAR(10);
    v_no_struk VARCHAR(50);
    v_status_transaksi VARCHAR(20);
    v_item JSONB;
    v_id_produk VARCHAR(10);
    v_qty INT;
    v_current_stock INT;
    v_min_stock INT;
    v_status VARCHAR(20);
    v_product_name TEXT;
    v_counter INT := 1;
    v_id_detail VARCHAR(10);
BEGIN
    v_id_transaksi := payload->>'id_transaksi';
    v_no_struk := payload->>'no_struk';
    v_status_transaksi := COALESCE(
        NULLIF(payload->>'status_transaksi', ''),
        CASE
            WHEN payload->>'metode_pembayaran' = 'Hutang' THEN 'Belum Lunas'
            ELSE 'Selesai'
        END
    );

    -- 1. Validasi & Lock Baris Produk
    FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
    LOOP
        v_id_produk := v_item->>'id_produk';
        v_qty := (v_item->>'jumlah')::INT;

        SELECT stok, stok_minimum, status, nama_produk
        INTO v_current_stock, v_min_stock, v_status, v_product_name
        FROM public.produk
        WHERE id_produk = v_id_produk
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Produk dengan kode % tidak ditemukan!', v_id_produk;
        END IF;

        IF v_status <> 'Aktif' THEN
            RAISE EXCEPTION 'Produk "%" sedang Nonaktif dan tidak dapat dijual!', v_product_name;
        END IF;

        IF v_current_stock < v_qty THEN
            RAISE EXCEPTION 'Stok untuk "%" tidak mencukupi! Sisa %, diminta %', v_product_name, v_current_stock, v_qty;
        END IF;
    END LOOP;

    -- 2. Insert Transaksi Header
    INSERT INTO public.transaksi (
        id_transaksi,
        no_struk,
        id_pelanggan,
        tanggal,
        subtotal,
        diskon,
        ppn,
        total_harga,
        metode_pembayaran,
        status_transaksi,
        uang_diterima,
        uang_kembalian,
        catatan
    ) VALUES (
        v_id_transaksi,
        v_no_struk,
        payload->>'id_pelanggan',
        COALESCE((payload->>'tanggal')::TIMESTAMPTZ, now()),
        (payload->>'subtotal')::NUMERIC,
        COALESCE((payload->>'diskon')::NUMERIC, 0),
        COALESCE((payload->>'ppn')::NUMERIC, 0),
        (payload->>'total_harga')::NUMERIC,
        payload->>'metode_pembayaran',
        v_status_transaksi,
        COALESCE((payload->>'uang_diterima')::NUMERIC, 0),
        COALESCE((payload->>'uang_kembalian')::NUMERIC, 0),
        payload->>'catatan'
    );

    -- 3. Insert Detail Transaksi & Kurangi Stok
    FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
    LOOP
        v_id_produk := v_item->>'id_produk';
        v_qty := (v_item->>'jumlah')::INT;
        v_id_detail := 'DTX-' || LPAD((EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT % 10000000::BIGINT + v_counter, 6, '0');
        v_counter := v_counter + 1;

        SELECT stok INTO v_current_stock FROM public.produk WHERE id_produk = v_id_produk;

        INSERT INTO public.detail_transaksi (
            id_detail,
            id_transaksi,
            id_produk,
            jumlah,
            harga_satuan,
            subtotal
        ) VALUES (
            v_id_detail,
            v_id_transaksi,
            v_id_produk,
            v_qty,
            (v_item->>'harga_satuan')::NUMERIC,
            (v_item->>'subtotal')::NUMERIC
        );

        -- Update Stok
        UPDATE public.produk
        SET stok = stok - v_qty
        WHERE id_produk = v_id_produk;

        -- Catat Riwayat Stok
        INSERT INTO public.riwayat_stok (
            id_produk,
            perubahan_stok,
            stok_sebelum,
            stok_sesudah,
            tipe_perubahan,
            referensi,
            keterangan
        ) VALUES (
            v_id_produk,
            -v_qty,
            v_current_stock,
            v_current_stock - v_qty,
            'Penjualan',
            v_no_struk,
            'Penjualan Kasir No. Struk ' || v_no_struk
        );
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'id_transaksi', v_id_transaksi,
        'no_struk', v_no_struk,
        'status_transaksi', v_status_transaksi
    );
END;
$$;

-- 4. Perbarui batalkan_transaksi agar juga dapat membatalkan transaksi 'Belum Lunas'
CREATE OR REPLACE FUNCTION public.batalkan_transaksi(p_id_transaksi VARCHAR, p_alasan TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_item RECORD;
    v_current_stock INT;
    v_no_struk VARCHAR(50);
    v_status VARCHAR(20);
BEGIN
    SELECT no_struk, status_transaksi INTO v_no_struk, v_status
    FROM public.transaksi
    WHERE id_transaksi = p_id_transaksi
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaksi % tidak ditemukan!', p_id_transaksi;
    END IF;

    IF v_status NOT IN ('Selesai', 'Belum Lunas') THEN
        RAISE EXCEPTION 'Hanya transaksi berstatus Selesai atau Belum Lunas yang dapat dibatalkan! Status saat ini: %', v_status;
    END IF;

    FOR v_item IN
        SELECT id_produk, jumlah
        FROM public.detail_transaksi
        WHERE id_transaksi = p_id_transaksi
    LOOP
        SELECT stok INTO v_current_stock
        FROM public.produk
        WHERE id_produk = v_item.id_produk
        FOR UPDATE;

        UPDATE public.produk
        SET stok = stok + v_item.jumlah
        WHERE id_produk = v_item.id_produk;

        INSERT INTO public.riwayat_stok (
            id_produk,
            perubahan_stok,
            stok_sebelum,
            stok_sesudah,
            tipe_perubahan,
            referensi,
            keterangan
        ) VALUES (
            v_item.id_produk,
            v_item.jumlah,
            v_current_stock,
            v_current_stock + v_item.jumlah,
            'Pembatalan',
            v_no_struk,
            'Pembatalan Transaksi No. Struk ' || v_no_struk || COALESCE(' - Alasan: ' || p_alasan, '')
        );
    END LOOP;

    UPDATE public.transaksi
    SET status_transaksi = 'Dibatalkan',
        alasan_pembatalan = p_alasan,
        dibatalkan_pada = now()
    WHERE id_transaksi = p_id_transaksi;

    RETURN jsonb_build_object(
        'success', true,
        'id_transaksi', p_id_transaksi,
        'status', 'Dibatalkan'
    );
END;
$$;

-- 5. Perbarui riwayat transaksi lama bermetode 'Hutang' yang masih berstatus 'Selesai'
UPDATE public.transaksi
SET status_transaksi = 'Belum Lunas'
WHERE metode_pembayaran = 'Hutang'
  AND status_transaksi = 'Selesai';

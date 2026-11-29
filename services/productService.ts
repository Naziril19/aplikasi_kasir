import { createClient } from '@/lib/supabase/client'
import { Produk, CreateProdukInput, UpdateProdukInput, ProductStats } from '@/types/pos'
import { INITIAL_PRODUK } from '@/lib/mockData'
import { sanitizeText, validateInputSecurity } from '@/lib/security'

/**
 * Mengambil daftar produk dari database Supabase (view v_produk atau tabel produk)
 */
export async function getProduk(): Promise<{ produk: Produk[]; isFallback: boolean }> {
  try {
    const supabase = createClient()

    // 1. Coba ambil dari database view v_produk terlebih dahulu
    const { data: viewData, error: viewError } = await supabase
      .from('v_produk')
      .select('*')
      .order('id_produk', { ascending: true })

    if (!viewError && viewData && viewData.length > 0) {
      return { produk: viewData as Produk[], isFallback: false }
    }

    // 2. Fallback query tabel produk langsung dengan join kategori
    const { data, error } = await supabase
      .from('produk')
      .select(`
        *,
        kategori:kategori(*)
      `)
      .order('id_produk', { ascending: true })

    if (error || !data || data.length === 0) {
      return { produk: INITIAL_PRODUK, isFallback: true }
    }

    const mappedProduk: Produk[] = data.map((item) => {
      const hModal = Number(item.harga_modal)
      const hJual = Number(item.harga_jual)
      const sQty = Number(item.stok)
      const sMin = Number(item.stok_minimum)

      let sKetersediaan: 'Habis' | 'Stok Menipis' | 'Tersedia' = 'Tersedia'
      if (sQty === 0) sKetersediaan = 'Habis'
      else if (sQty <= sMin) sKetersediaan = 'Stok Menipis'

      return {
        ...item,
        harga_modal: hModal,
        harga_jual: hJual,
        stok: sQty,
        stok_minimum: sMin,
        nama_kategori: item.kategori?.nama_kategori,
        margin_rp: hJual - hModal,
        margin_persen: hModal > 0 ? Math.round(((hJual - hModal) / hModal) * 100 * 100) / 100 : 0,
        total_nilai_aset: hModal * sQty,
        status_stok: sKetersediaan,
      }
    })

    return { produk: mappedProduk, isFallback: false }
  } catch (err) {
    console.warn('Menggunakan data produk awal perkakas:', err)
    return { produk: INITIAL_PRODUK, isFallback: true }
  }
}

/**
 * Menambahkan produk baru ke database Supabase
 */
export async function createProduk(input: CreateProdukInput): Promise<Produk> {
  const supabase = createClient()

  // 1. Validasi Keamanan (Deteksi SQL Injection & XSS)
  const secName = validateInputSecurity(input.nama_produk)
  const secBarcode = validateInputSecurity(input.barcode)
  const secId = validateInputSecurity(input.id_produk)

  if (!secName.isSafe || !secBarcode.isSafe || !secId.isSafe) {
    throw new Error('Input produk mengandung karakter atau pola serangan yang tidak diizinkan!')
  }

  const payload = {
    id_produk: sanitizeText(input.id_produk, 10),
    barcode: sanitizeText(input.barcode, 20),
    nama_produk: sanitizeText(input.nama_produk, 150),
    id_kategori: sanitizeText(input.id_kategori, 10),
    satuan: sanitizeText(input.satuan, 30),
    harga_modal: Number(input.harga_modal),
    harga_jual: Number(input.harga_jual),
    stok: Number(input.stok),
    stok_minimum: Number(input.stok_minimum),
    foto_produk: sanitizeText(input.foto_produk || `${input.id_produk}.jpg`, 200),
    status: input.status,
  }

  const { data, error } = await supabase
    .from('produk')
    .insert([payload])
    .select(`
      *,
      kategori:kategori(*)
    `)
    .single()

  if (error) {
    throw new Error(error.message)
  }

  const hModal = Number(data.harga_modal)
  const hJual = Number(data.harga_jual)
  const sQty = Number(data.stok)
  const sMin = Number(data.stok_minimum)

  let sKetersediaan: 'Habis' | 'Stok Menipis' | 'Tersedia' = 'Tersedia'
  if (sQty === 0) sKetersediaan = 'Habis'
  else if (sQty <= sMin) sKetersediaan = 'Stok Menipis'

  return {
    ...data,
    nama_kategori: data.kategori?.nama_kategori,
    margin_rp: hJual - hModal,
    margin_persen: hModal > 0 ? Math.round(((hJual - hModal) / hModal) * 100 * 100) / 100 : 0,
    total_nilai_aset: hModal * sQty,
    status_stok: sKetersediaan,
  } as Produk
}

/**
 * Memperbarui data produk yang sudah ada di Supabase
 */
export async function updateProduk(
  id_produk: string,
  input: UpdateProdukInput
): Promise<Produk> {
  const supabase = createClient()

  const payload: Record<string, unknown> = {}
  if (input.nama_produk !== undefined) {
    if (!validateInputSecurity(input.nama_produk).isSafe) throw new Error('Nama produk tidak aman!')
    payload.nama_produk = sanitizeText(input.nama_produk, 150)
  }
  if (input.barcode !== undefined) {
    if (!validateInputSecurity(input.barcode).isSafe) throw new Error('Barcode tidak aman!')
    payload.barcode = sanitizeText(input.barcode, 20)
  }
  if (input.id_kategori !== undefined) payload.id_kategori = sanitizeText(input.id_kategori, 10)
  if (input.satuan !== undefined) payload.satuan = sanitizeText(input.satuan, 30)
  if (input.harga_modal !== undefined) payload.harga_modal = Number(input.harga_modal)
  if (input.harga_jual !== undefined) payload.harga_jual = Number(input.harga_jual)
  if (input.stok !== undefined) payload.stok = Number(input.stok)
  if (input.stok_minimum !== undefined) payload.stok_minimum = Number(input.stok_minimum)
  if (input.foto_produk !== undefined) payload.foto_produk = sanitizeText(input.foto_produk, 200)
  if (input.status !== undefined) payload.status = input.status

  const { data, error } = await supabase
    .from('produk')
    .update(payload)
    .eq('id_produk', id_produk)
    .select(`
      *,
      kategori:kategori(*)
    `)
    .single()

  if (error) {
    throw new Error(error.message)
  }

  const hModal = Number(data.harga_modal)
  const hJual = Number(data.harga_jual)
  const sQty = Number(data.stok)
  const sMin = Number(data.stok_minimum)

  let sKetersediaan: 'Habis' | 'Stok Menipis' | 'Tersedia' = 'Tersedia'
  if (sQty === 0) sKetersediaan = 'Habis'
  else if (sQty <= sMin) sKetersediaan = 'Stok Menipis'

  return {
    ...data,
    nama_kategori: data.kategori?.nama_kategori,
    margin_rp: hJual - hModal,
    margin_persen: hModal > 0 ? Math.round(((hJual - hModal) / hModal) * 100 * 100) / 100 : 0,
    total_nilai_aset: hModal * sQty,
    status_stok: sKetersediaan,
  } as Produk
}

/**
 * Menghapus produk atau mengubah status menjadi Nonaktif jika ada riwayat transaksi
 */
export async function deleteProduk(
  id_produk: string
): Promise<{ success: boolean; softDeleted: boolean; message: string }> {
  const supabase = createClient()

  // Cek apakah produk memiliki riwayat transaksi di detail_transaksi
  const { data: trxHistory } = await supabase
    .from('detail_transaksi')
    .select('id_detail')
    .eq('id_produk', id_produk)
    .limit(1)

  if (trxHistory && trxHistory.length > 0) {
    // Soft delete: ubah status menjadi Nonaktif
    const { error: updateError } = await supabase
      .from('produk')
      .update({ status: 'Nonaktif' })
      .eq('id_produk', id_produk)

    if (updateError) {
      throw new Error(updateError.message)
    }

    return {
      success: true,
      softDeleted: true,
      message: 'Produk memiliki riwayat transaksi, status diubah menjadi Nonaktif.',
    }
  }

  // Jika belum ada transaksi, hapus secara permanen
  const { error: deleteError } = await supabase
    .from('produk')
    .delete()
    .eq('id_produk', id_produk)

  if (deleteError) {
    // Jika ada foreign key restriction lain, fallback ke Nonaktif
    const { error: fallbackError } = await supabase
      .from('produk')
      .update({ status: 'Nonaktif' })
      .eq('id_produk', id_produk)

    if (fallbackError) {
      throw new Error(deleteError.message)
    }

    return {
      success: true,
      softDeleted: true,
      message: 'Produk memiliki keterkaitan data, status dinonaktifkan.',
    }
  }

  return {
    success: true,
    softDeleted: false,
    message: 'Produk berhasil dihapus secara permanen.',
  }
}

/**
 * Penyesuaian stok cepat (+1 atau -1) dengan pencatatan audit trail
 */
export async function quickAdjustStok(
  id_produk: string,
  delta: number
): Promise<{ newStock: number; status_stok: 'Habis' | 'Stok Menipis' | 'Tersedia' }> {
  const supabase = createClient()

  // Ambil stok dan stok minimum saat ini
  const { data: current, error: fetchError } = await supabase
    .from('produk')
    .select('stok, stok_minimum')
    .eq('id_produk', id_produk)
    .single()

  if (fetchError || !current) {
    throw new Error('Produk tidak ditemukan.')
  }

  const currentStock = Number(current.stok)
  const minStock = Number(current.stok_minimum)
  const nextStock = Math.max(0, currentStock + delta)

  const { error: updateError } = await supabase
    .from('produk')
    .update({ stok: nextStock })
    .eq('id_produk', id_produk)

  if (updateError) {
    throw new Error(updateError.message)
  }

  // Catat riwayat pergerakan stok jika tabel riwayat_stok ada
  try {
    await supabase.from('riwayat_stok').insert([
      {
        id_produk,
        perubahan_stok: delta,
        stok_sebelum: currentStock,
        stok_sesudah: nextStock,
        tipe_perubahan: 'Penyesuaian',
        referensi: 'Quick Adjust POS',
        keterangan: `Penyesuaian stok manual (${delta > 0 ? `+${delta}` : delta}) via Manajemen Produk`,
      },
    ])
  } catch (logErr) {
    console.warn('Gagal mencatat log riwayat stok:', logErr)
  }

  let sKetersediaan: 'Habis' | 'Stok Menipis' | 'Tersedia' = 'Tersedia'
  if (nextStock === 0) sKetersediaan = 'Habis'
  else if (nextStock <= minStock) sKetersediaan = 'Stok Menipis'

  return { newStock: nextStock, status_stok: sKetersediaan }
}

/**
 * Menghitung ringkasan statistik persediaan barang dari array produk
 * Hanya menghitung produk yang berstatus 'Aktif'
 */
export function calculateProductStats(products: Produk[]): ProductStats {
  const activeProducts = products.filter((p) => p.status === 'Aktif')

  const total_produk = activeProducts.length
  const total_unit_stok = activeProducts.reduce((sum, p) => sum + (Number(p.stok) || 0), 0)
  const nilai_persediaan_hpp = activeProducts.reduce(
    (sum, p) => sum + (Number(p.harga_modal) || 0) * (Number(p.stok) || 0),
    0
  )
  const stok_menipis = activeProducts.filter(
    (p) => Number(p.stok) > 0 && Number(p.stok) <= Number(p.stok_minimum)
  ).length
  const stok_habis = activeProducts.filter((p) => Number(p.stok) === 0).length

  return {
    total_produk,
    total_unit_stok,
    nilai_persediaan_hpp,
    stok_menipis,
    stok_habis,
  }
}

/**
 * Mengunggah gambar ke storage bucket Supabase 'produk'
 */
export async function uploadProductImage(file: File, id_produk: string): Promise<string> {
  const supabase = createClient()

  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
  if (!validTypes.includes(file.type)) {
    throw new Error('Format file harus berupa JPG, PNG, atau WEBP.')
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran foto produk maksimal 5MB.')
  }

  const fileExt = file.name.split('.').pop() || 'jpg'
  const fileName = `${id_produk}.${fileExt}`

  const { error: uploadError } = await supabase.storage
    .from('produk')
    .upload(fileName, file, {
      cacheControl: '3600',
      upsert: true,
    })

  if (uploadError) {
    throw new Error(`Gagal mengunggah foto ke storage produk: ${uploadError.message}`)
  }

  return fileName
}

/**
 * Mencari produk secara langsung berdasarkan kode barcode (EAN-13 / barcode)
 */
export async function getProdukByBarcode(barcode: string): Promise<Produk | null> {
  const cleanBarcode = barcode.trim()
  if (!cleanBarcode) return null

  // Validasi Keamanan Input Barcode
  if (!validateInputSecurity(cleanBarcode).isSafe) {
    throw new Error('Kode barcode mengandung karakter tidak diizinkan!')
  }

  const supabase = createClient()

  // 1. Coba query ke view v_produk terlebih dahulu
  const { data: viewData, error: viewError } = await supabase
    .from('v_produk')
    .select('*')
    .eq('barcode', cleanBarcode)
    .maybeSingle()

  if (!viewError && viewData) {
    return viewData as Produk
  }

  // 2. Query ke tabel produk dengan relasi kategori
  const { data, error } = await supabase
    .from('produk')
    .select(`
      *,
      kategori:kategori(*)
    `)
    .eq('barcode', cleanBarcode)
    .maybeSingle()

  if (error || !data) {
    return null
  }

  const hModal = Number(data.harga_modal)
  const hJual = Number(data.harga_jual)
  const sQty = Number(data.stok)
  const sMin = Number(data.stok_minimum)

  let sKetersediaan: 'Habis' | 'Stok Menipis' | 'Tersedia' = 'Tersedia'
  if (sQty === 0) sKetersediaan = 'Habis'
  else if (sQty <= sMin) sKetersediaan = 'Stok Menipis'

  return {
    ...data,
    nama_kategori: data.kategori?.nama_kategori,
    margin_rp: hJual - hModal,
    margin_persen: hModal > 0 ? Math.round(((hJual - hModal) / hModal) * 100 * 100) / 100 : 0,
    total_nilai_aset: hModal * sQty,
    status_stok: sKetersediaan,
  } as Produk
}

/**
 * Validasi apakah barcode unik di database Supabase
 */
export async function isBarcodeUnique(
  barcode: string,
  excludeIdProduk?: string
): Promise<boolean> {
  const cleanBarcode = barcode.trim()
  if (!cleanBarcode) return true

  const supabase = createClient()
  let query = supabase.from('produk').select('id_produk').eq('barcode', cleanBarcode)

  if (excludeIdProduk) {
    query = query.neq('id_produk', excludeIdProduk)
  }

  const { data, error } = await query
  if (error) {
    console.warn('Gagal memvalidasi keunikan barcode:', error)
    return true
  }

  return (data || []).length === 0
}

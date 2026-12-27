import { createClient } from '@/lib/supabase/client'
import { sanitizeText, validateInputSecurity } from '@/lib/security'
import {
  ProsesTransaksiPayload,
  TransactionResult,
  TodayStats,
  Transaksi,
  TransaksiFilterState,
  DetailTransaksi,
  StatusTransaksi,
} from '@/types/pos'

function resolveInitialStatus(payload: ProsesTransaksiPayload): StatusTransaksi {
  if (payload.status_transaksi) return payload.status_transaksi
  return payload.metode_pembayaran === 'Hutang' ? 'Belum Lunas' : 'Selesai'
}

export async function prosesTransaksi(
  payload: ProsesTransaksiPayload
): Promise<TransactionResult> {
  const supabase = createClient()

  // Validasi & Sanitasi Keamanan Input Transaksi
  if (payload.catatan) {
    if (!validateInputSecurity(payload.catatan).isSafe) {
      throw new Error('Catatan transaksi mengandung karakter atau pola serangan yang tidak diizinkan!')
    }
    payload.catatan = sanitizeText(payload.catatan, 250)
  }

  const initialStatus = resolveInitialStatus(payload)
  const payloadWithStatus: ProsesTransaksiPayload = {
    ...payload,
    status_transaksi: initialStatus,
  }

  try {
    // 1. Panggil stored procedure PostgreSQL RPC proses_transaksi_kasir
    const { data, error } = await supabase.rpc('proses_transaksi_kasir', {
      payload: payloadWithStatus,
    })

    if (error) {
      // Jika constraint database belum mendukung 'Belum Lunas', sampaikan pesan yang jelas
      if (error.code === '23514' && initialStatus === 'Belum Lunas') {
        throw new Error(
          'Database belum mendukung status "Belum Lunas". Jalankan file migration_hutang.sql di Supabase SQL Editor terlebih dahulu.'
        )
      }
      // Jika RPC belum ada di database, signature tidak cocok, atau error function, gunakan fallback transaksi manual Supabase
      console.warn('RPC proses_transaksi_kasir tidak tersedia / gagal, menggunakan manualProsesTransaksi:', error)
      return await manualProsesTransaksi(payloadWithStatus)
    }

    if (data && data.id_transaksi) {
      // Safeguard jika RPC di database masih versi lama yang memaksa status 'Selesai'
      if (initialStatus === 'Belum Lunas' && data.status_transaksi !== 'Belum Lunas') {
        const { error: statusErr } = await supabase
          .from('transaksi')
          .update({ status_transaksi: 'Belum Lunas' })
          .eq('id_transaksi', data.id_transaksi)

        if (statusErr) {
          console.warn('Gagal memperbarui status transaksi hutang ke Belum Lunas:', statusErr)
          if (statusErr.code === '23514') {
            throw new Error(
              'Database belum mendukung status "Belum Lunas". Jalankan file migration_hutang.sql di Supabase SQL Editor terlebih dahulu.'
            )
          }
        }
      }

      return {
        success: true,
        id_transaksi: data.id_transaksi,
        no_struk: data.no_struk || payload.no_struk,
      }
    }

    return await manualProsesTransaksi(payloadWithStatus)
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('migration_hutang.sql')) {
      throw err
    }
    console.warn('Exception in prosesTransaksi RPC, beralih ke manualProsesTransaksi:', err)
    return await manualProsesTransaksi(payloadWithStatus)
  }
}

/**
 * Fallback jika RPC function belum di-deploy di Supabase SQL Editor
 */
async function manualProsesTransaksi(
  payload: ProsesTransaksiPayload
): Promise<TransactionResult> {
  const supabase = createClient()

  // Validasi & Sanitasi Keamanan Input Transaksi
  if (payload.catatan) {
    if (!validateInputSecurity(payload.catatan).isSafe) {
      throw new Error('Catatan transaksi mengandung karakter atau pola serangan yang tidak diizinkan!')
    }
    payload.catatan = sanitizeText(payload.catatan, 250)
  }

  const initialStatus = resolveInitialStatus(payload)

  // 1. Insert tabel transaksi
  const { error: trxError } = await supabase.from('transaksi').insert([
    {
      id_transaksi: payload.id_transaksi,
      no_struk: payload.no_struk,
      id_pelanggan: payload.id_pelanggan || null,
      tanggal: payload.tanggal || new Date().toISOString(),
      subtotal: payload.subtotal,
      diskon: payload.diskon,
      ppn: payload.ppn,
      total_harga: payload.total_harga,
      metode_pembayaran: payload.metode_pembayaran,
      status_transaksi: initialStatus,
      uang_diterima: payload.uang_diterima,
      uang_kembalian: payload.uang_kembalian,
      catatan: payload.catatan || null,
    },
  ])

  if (trxError) {
    // Jika constraint database belum mendukung 'Belum Lunas'
    if (trxError.code === '23514' && initialStatus === 'Belum Lunas') {
      throw new Error(
        'Database belum mendukung status "Belum Lunas". Jalankan file migration_hutang.sql di Supabase SQL Editor terlebih dahulu.'
      )
    }
    // Jika tabel belum dibuat di Supabase
    if (trxError.code === 'PGRST205') {
      return {
        success: true,
        id_transaksi: payload.id_transaksi,
        no_struk: payload.no_struk,
      }
    }
    console.error('Gagal insert transaksi:', trxError)
    throw new Error(`Gagal menyimpan transaksi: ${trxError.message}`)
  }

  // 2. Insert detail transaksi (id_detail max 10 char: 'DTX-' + 6 digit)
  // Catatan: detail_transaksi di Supabase hanya memiliki kolom:
  // id_detail, id_transaksi, id_produk, jumlah, harga_satuan, subtotal
  const itemsToInsert = payload.items.map((item) => ({
    id_detail: `DTX-${String(Math.floor(100000 + Math.random() * 900000))}`,
    id_transaksi: payload.id_transaksi,
    id_produk: item.id_produk,
    jumlah: item.jumlah,
    harga_satuan: item.harga_satuan,
    subtotal: item.subtotal,
  }))

  const { error: dtxError } = await supabase.from('detail_transaksi').insert(itemsToInsert)
  if (dtxError) {
    console.error('Gagal insert detail_transaksi:', dtxError)
  }

  // 3. Decrement stok di tabel produk
  for (const item of payload.items) {
    try {
      const { data: prod } = await supabase
        .from('produk')
        .select('stok')
        .eq('id_produk', item.id_produk)
        .single()

      if (prod) {
        const newStock = Math.max(0, prod.stok - item.jumlah)
        await supabase
          .from('produk')
          .update({ stok: newStock })
          .eq('id_produk', item.id_produk)

        // Catat riwayat stok
        await supabase.from('riwayat_stok').insert([
          {
            id_produk: item.id_produk,
            perubahan_stok: -item.jumlah,
            stok_sebelum: prod.stok,
            stok_sesudah: newStock,
            tipe_perubahan: 'Penjualan',
            referensi: payload.no_struk,
            keterangan: `Penjualan Kasir No. Struk ${payload.no_struk}`,
          },
        ])
      }
    } catch (e) {
      console.warn('Gagal kurangi stok produk:', e)
    }
  }

  return {
    success: true,
    id_transaksi: payload.id_transaksi,
    no_struk: payload.no_struk,
  }
}

/**
 * Ambil daftar transaksi dengan relasi pelanggan dan detail transaksi
 */
export async function getRiwayatTransaksi(
  filters?: Partial<TransaksiFilterState>
): Promise<{
  transactions: Transaksi[]
  totalCount: number
  filteredCount: number
}> {
  try {
    const supabase = createClient()

    // Ambil seluruh transaksi dengan join pelanggan dan detail produk
    let query = supabase
      .from('transaksi')
      .select(
        `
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
        catatan,
        created_at,
        pelanggan:id_pelanggan (id_pelanggan, nama_pelanggan),
        detail_transaksi (
          id_detail,
          id_transaksi,
          id_produk,
          jumlah,
          harga_satuan,
          subtotal,
          produk:id_produk (id_produk, nama_produk, satuan, foto_produk, harga_modal)
        )
      `
      )
      .order('tanggal', { ascending: false })

    // Filter metode pembayaran di level database
    if (filters?.paymentMethod && filters.paymentMethod !== 'all') {
      query = query.eq('metode_pembayaran', filters.paymentMethod)
    }

    const { data, error } = await query

    if (error || !data) {
      console.warn('Gagal memuat transaksi dari Supabase:', error)
      return { transactions: [], totalCount: 0, filteredCount: 0 }
    }

    // Normalisasi dan parsing data transaksi
    interface RawDetailRow {
      id_detail: string
      id_transaksi: string
      id_produk: string
      nama_produk_snapshot?: string
      jumlah: number
      harga_satuan: number
      harga_modal_satuan?: number | null
      subtotal: number
      created_at?: string
      produk?: {
        id_produk: string
        nama_produk: string
        satuan: string
        harga_modal?: number | null
        foto_produk?: string | null
      } | {
        id_produk: string
        nama_produk: string
        satuan: string
        harga_modal?: number | null
        foto_produk?: string | null
      }[] | null
    }

    interface RawTransaksiRow {
      id_transaksi: string
      no_struk: string
      id_pelanggan?: string | null
      tanggal: string
      subtotal: number
      diskon: number
      ppn: number
      total_harga: number
      metode_pembayaran: string
      status_transaksi: string
      uang_diterima: number
      uang_kembalian: number
      catatan?: string | null
      tipe_layanan?: string | null
      alasan_pembatalan?: string | null
      dibatalkan_pada?: string | null
      nama_kasir?: string | null
      created_at?: string
      pelanggan?: {
        id_pelanggan: string
        nama_pelanggan: string
      } | {
        id_pelanggan: string
        nama_pelanggan: string
      }[] | null
      detail_transaksi?: RawDetailRow[]
    }

    const rawList = data as unknown as RawTransaksiRow[]

    const formattedList: Transaksi[] = rawList.map((row) => {
      // Normalisasi pelanggan
      const custObj = Array.isArray(row.pelanggan) ? row.pelanggan[0] : row.pelanggan
      const namaPelanggan =
        custObj?.nama_pelanggan ||
        (row.catatan ? row.catatan : 'Pelanggan Umum')

      // Normalisasi tipe layanan
      const tipeLayanan = row.tipe_layanan || 'Langsung'

      // Normalisasi status transaksi:
      // - 'Batal' -> 'Dibatalkan'
      // - Semua transaksi 'Hutang' yang belum dibatalkan otomatis berstatus 'Belum Lunas'
      const isCancelledRow =
        row.status_transaksi === 'Batal' || row.status_transaksi === 'Dibatalkan'
      const statusNormal: Transaksi['status_transaksi'] = isCancelledRow
        ? 'Dibatalkan'
        : row.metode_pembayaran === 'Hutang'
        ? 'Belum Lunas'
        : (row.status_transaksi as Transaksi['status_transaksi'])

      // Normalisasi detail transaksi
      const items: DetailTransaksi[] = (row.detail_transaksi || []).map((d) => {
        const prodObj = Array.isArray(d.produk) ? d.produk[0] : d.produk
        const hargaModal =
          prodObj?.harga_modal !== undefined && prodObj?.harga_modal !== null
            ? Number(prodObj.harga_modal)
            : null

        return {
          id_detail: d.id_detail,
          id_transaksi: d.id_transaksi,
          id_produk: d.id_produk,
          nama_produk_snapshot: d.nama_produk_snapshot || prodObj?.nama_produk || 'Produk Perkakas',
          jumlah: Number(d.jumlah) || 1,
          harga_satuan: Number(d.harga_satuan) || 0,
          harga_modal_satuan: hargaModal,
          subtotal: Number(d.subtotal) || 0,
          created_at: d.created_at,
          produk: prodObj
            ? {
                id_produk: prodObj.id_produk,
                barcode: '',
                nama_produk: prodObj.nama_produk,
                id_kategori: '',
                satuan: prodObj.satuan || 'Pcs',
                harga_modal: hargaModal || 0,
                harga_jual: Number(d.harga_satuan) || 0,
                margin_rp: 0,
                margin_persen: 0,
                stok: 0,
                stok_minimum: 0,
                total_nilai_aset: 0,
                foto_produk: prodObj.foto_produk || null,
                status: 'Aktif',
                status_stok: 'Tersedia',
              }
            : undefined,
        }
      })

      return {
        id_transaksi: row.id_transaksi,
        no_struk: row.no_struk,
        nomor_struk: row.no_struk,
        id_pelanggan: row.id_pelanggan,
        nama_pelanggan: namaPelanggan,
        pelanggan: custObj ? { id_pelanggan: custObj.id_pelanggan, nama_pelanggan: custObj.nama_pelanggan } : null,
        tanggal: row.tanggal,
        subtotal: Number(row.subtotal) || 0,
        diskon: Number(row.diskon) || 0,
        ppn: Number(row.ppn) || 0,
        total_harga: Number(row.total_harga) || 0,
        metode_pembayaran: (row.metode_pembayaran || 'Tunai') as Transaksi['metode_pembayaran'],
        tipe_layanan: tipeLayanan,
        status_transaksi: statusNormal,
        uang_diterima: Number(row.uang_diterima) || 0,
        uang_kembalian: Number(row.uang_kembalian) || 0,
        catatan: row.catatan,
        alasan_pembatalan: row.alasan_pembatalan,
        dibatalkan_pada: row.dibatalkan_pada,
        nama_kasir: row.nama_kasir || 'Kasir Toko',
        items,
        created_at: row.created_at,
      }
    })

    // Filter status transaksi setelah normalisasi (agar hutang lama berstatus 'Selesai' ikut masuk 'Belum Lunas')
    let filtered = formattedList
    if (filters?.statusFilter === 'Selesai') {
      filtered = filtered.filter((trx) => trx.status_transaksi === 'Selesai')
    } else if (filters?.statusFilter === 'Belum Lunas') {
      filtered = filtered.filter((trx) => trx.status_transaksi === 'Belum Lunas')
    } else if (filters?.statusFilter === 'Dibatalkan') {
      filtered = filtered.filter(
        (trx) => trx.status_transaksi === 'Dibatalkan' || trx.status_transaksi === 'Batal'
      )
    }

    // Filter tambahan di level client (search multi-field: no_struk, nama_pelanggan, nama_produk, id_produk)
    if (filters?.searchQuery) {
      const q = filters.searchQuery.toLowerCase().trim()
      filtered = filtered.filter((trx) => {
        const matchesStruk = trx.no_struk.toLowerCase().includes(q)
        const matchesCust = trx.nama_pelanggan?.toLowerCase().includes(q)
        const matchesCatatan = trx.catatan?.toLowerCase().includes(q)
        const matchesItems = trx.items?.some(
          (item) =>
            item.nama_produk_snapshot?.toLowerCase().includes(q) ||
            item.produk?.nama_produk.toLowerCase().includes(q) ||
            item.id_produk.toLowerCase().includes(q)
        )

        return matchesStruk || matchesCust || matchesCatatan || matchesItems
      })
    }

    return {
      transactions: filtered,
      totalCount: formattedList.length,
      filteredCount: filtered.length,
    }
  } catch (err) {
    console.warn('Exception in getRiwayatTransaksi:', err)
    return { transactions: [], totalCount: 0, filteredCount: 0 }
  }
}

/**
 * Hapus transaksi secara aman & atomik dengan pemulihan stok barang jika transaksi berstatus Selesai
 */
export async function hapusTransaksi(
  id_transaksi: string,
  alasan?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()

  // Validasi & Sanitasi Keamanan Alasan Penghapusan
  const cleanAlasan = alasan ? sanitizeText(alasan, 250) : undefined
  if (alasan && !validateInputSecurity(alasan).isSafe) {
    throw new Error('Alasan penghapusan transaksi mengandung karakter atau pola serangan yang tidak diizinkan!')
  }

  try {
    // 1. Ambil data transaksi yang akan dihapus
    const { data: trx, error: fetchErr } = await supabase
      .from('transaksi')
      .select('id_transaksi, no_struk, status_transaksi')
      .eq('id_transaksi', id_transaksi)
      .single()

    if (fetchErr || !trx) {
      return { success: false, error: 'Transaksi tidak ditemukan.' }
    }

    // 2. Jika transaksi berstatus Selesai atau Belum Lunas, pulihkan stok barang
    if (trx.status_transaksi === 'Selesai' || trx.status_transaksi === 'Belum Lunas') {
      const { data: details } = await supabase
        .from('detail_transaksi')
        .select('id_produk, jumlah')
        .eq('id_transaksi', id_transaksi)

      if (details && details.length > 0) {
        for (const item of details) {
          const { data: prod } = await supabase
            .from('produk')
            .select('stok')
            .eq('id_produk', item.id_produk)
            .single()

          if (prod) {
            const currentStock = Number(prod.stok) || 0
            const restoredStock = currentStock + Number(item.jumlah)

            await supabase
              .from('produk')
              .update({ stok: restoredStock })
              .eq('id_produk', item.id_produk)

            // Catat riwayat stok penghapusan
            await supabase.from('riwayat_stok').insert([
              {
                id_produk: item.id_produk,
                perubahan_stok: Number(item.jumlah),
                stok_sebelum: currentStock,
                stok_sesudah: restoredStock,
                tipe_perubahan: 'Penghapusan Transaksi',
                referensi: trx.no_struk,
                keterangan: `Penghapusan Transaksi No. Struk ${trx.no_struk}${
                  cleanAlasan ? ` - Alasan: ${cleanAlasan}` : ''
                }`,
              },
            ])
          }
        }
      }
    }

    // 3. Hapus data dari detail_transaksi terlebih dahulu
    const { error: delDetailsErr } = await supabase
      .from('detail_transaksi')
      .delete()
      .eq('id_transaksi', id_transaksi)

    if (delDetailsErr) {
      console.warn('Gagal menghapus detail_transaksi:', delDetailsErr)
    }

    // 4. Hapus data dari transaksi
    const { error: delTrxErr } = await supabase
      .from('transaksi')
      .delete()
      .eq('id_transaksi', id_transaksi)

    if (delTrxErr) {
      return { success: false, error: `Gagal menghapus data transaksi: ${delTrxErr.message}` }
    }

    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, error: msg }
  }
}

/**
 * Batalkan transaksi (alias kompatibilitas mengarah ke hapusTransaksi)
 */
export async function batalkanTransaksi(
  id_transaksi: string,
  alasan?: string
): Promise<{ success: boolean; error?: string }> {
  return hapusTransaksi(id_transaksi, alasan)
}

/**
 * Lunasi transaksi hutang: ubah status menjadi Selesai dan catat metode pelunasan
 */
export async function lunasiHutang(
  id_transaksi: string,
  metodePelunasan: 'Tunai' | 'QRIS' | 'Transfer',
  uangDiterima: number,
  uangKembalian: number,
  catatanPelunasan?: string
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient()

  const cleanCatatan = catatanPelunasan ? sanitizeText(catatanPelunasan, 150) : ''
  if (catatanPelunasan && !validateInputSecurity(catatanPelunasan).isSafe) {
    return {
      success: false,
      error: 'Catatan pelunasan mengandung karakter atau pola yang tidak diizinkan!',
    }
  }

  try {
    const { data: trx, error: fetchErr } = await supabase
      .from('transaksi')
      .select('id_transaksi, status_transaksi, metode_pembayaran, total_harga, catatan')
      .eq('id_transaksi', id_transaksi)
      .single()

    if (fetchErr || !trx) {
      return { success: false, error: 'Transaksi hutang tidak ditemukan.' }
    }

    const isUnpaidDebt =
      trx.status_transaksi === 'Belum Lunas' ||
      (trx.metode_pembayaran === 'Hutang' &&
        trx.status_transaksi !== 'Dibatalkan' &&
        trx.status_transaksi !== 'Batal')

    if (!isUnpaidDebt) {
      return {
        success: false,
        error: `Transaksi ini sudah berstatus "${trx.status_transaksi}".`,
      }
    }

    const totalHarga = Number(trx.total_harga) || 0
    if (metodePelunasan === 'Tunai' && uangDiterima < totalHarga) {
      return {
        success: false,
        error: 'Nominal uang tunai yang diterima kurang dari total hutang.',
      }
    }

    const settledAt = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const settlementTag = cleanCatatan
      ? `Lunas (${metodePelunasan}, ${settledAt}: ${cleanCatatan})`
      : `Lunas (${metodePelunasan}, ${settledAt})`
    const updatedCatatan = sanitizeText(
      [trx.catatan, settlementTag].filter(Boolean).join(' | '),
      250
    )

    const { error: updateErr } = await supabase
      .from('transaksi')
      .update({
        status_transaksi: 'Selesai',
        metode_pembayaran: metodePelunasan,
        uang_diterima: metodePelunasan === 'Tunai' ? uangDiterima : totalHarga,
        uang_kembalian: metodePelunasan === 'Tunai' ? Math.max(0, uangKembalian) : 0,
        catatan: updatedCatatan,
      })
      .eq('id_transaksi', id_transaksi)

    if (updateErr) {
      return {
        success: false,
        error: `Gagal melunasi hutang: ${updateErr.message}`,
      }
    }

    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return { success: false, error: msg }
  }
}

export async function getTodayStats(): Promise<TodayStats> {
  try {
    const supabase = createClient()
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const { data, error } = await supabase
      .from('transaksi')
      .select('total_harga, metode_pembayaran')
      .eq('status_transaksi', 'Selesai')
      .neq('metode_pembayaran', 'Hutang')
      .gte('tanggal', today.toISOString())

    if (error || !data) {
      return { total_omzet: 0, total_transactions: 0 }
    }

    const total_omzet = data.reduce((acc, curr) => acc + Number(curr.total_harga || 0), 0)
    return {
      total_omzet,
      total_transactions: data.length,
    }
  } catch {
    return { total_omzet: 0, total_transactions: 0 }
  }
}

/**
 * Penyusun berkas laporan harian dan mingguan.
 *
 * Dipakai oleh dua jalur: Edge Function `laporan-harian` di Supabase, dan
 * fungsi peladen `web/api/laporan-harian.mjs` di Vercel (dirangkai oleh
 * tools/susun-api-laporan.mjs). Bahan laporan diterima sudah jadi; berkas
 * ini tidak membaca basis data dan tidak mengirim apa pun, supaya kedua jalur
 * menghasilkan PDF yang sama persis dari bahan yang sama.
 */

import { susunPdf, amankanTeks } from './pdf.ts'
// @ts-ignore modul JavaScript murni tanpa tipe
import { susunInfografis } from './infografis.js'
// @ts-ignore modul JavaScript murni tanpa tipe
import { svgInfografis } from './infografis-svg.js'
// @ts-ignore modul JavaScript murni tanpa tipe
import { BATAS, DARATAN, TETANGGA } from './peta-indonesia.js'
// @ts-ignore modul JavaScript murni tanpa tipe
import { PROVINSI, PROVINSI_INDUK } from './peta-provinsi.js'

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
const BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']

/** Tanggal hari ini menurut WIB, sebagai YYYY-MM-DD. */
export function hariIniWib(): string {
  const w = new Date(Date.now() + 7 * 3600 * 1000)
  return w.toISOString().slice(0, 10)
}

export function kemarinWib(): string {
  const w = new Date(Date.now() + 7 * 3600 * 1000 - 24 * 3600 * 1000)
  return w.toISOString().slice(0, 10)
}

/** "Senin, 31 Agustus 2026" — bentuk yang dipakai laporan di layar. */
export function tanggalPanjang(iso: string): string {
  const [t, b, h] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(t, b - 1, h))
  return `${HARI[d.getUTCDay()]}, ${h} ${BULAN[b - 1]} ${t}`
}

/**
 * Nomor laporan, bentuknya sama dengan yang dipakai laporan di layar.
 * Urutannya adalah hari keberapa dalam bulan itu — bukan penghitung yang
 * disimpan, sebab penghitung menuntut satu tabel lagi yang harus dijaga tetap
 * benar, dan dua laporan untuk hari yang sama justru sebaiknya bernomor sama.
 */
export function nomorLaporan(iso: string): string {
  const [t, b, h] = iso.split('-').map(Number)
  return `LAP-H/${String(h).padStart(4, '0')}/${ROMAWI[b - 1]}/${t}`
}

/**
 * Nomor laporan mingguan. Bentuknya dibedakan dari harian dengan sengaja:
 * dua laporan yang bernomor sama tetapi memuat rentang berbeda adalah dua
 * berkas yang tidak bisa dibedakan dalam arsip.
 */
export function nomorMingguan(mulai: string, selesai: string): string {
  const [t, b] = selesai.split('-').map(Number)
  const [, , h] = mulai.split('-').map(Number)
  return `LAP-M/${String(h).padStart(4, '0')}/${ROMAWI[b - 1]}/${t}`
}

/** Menggeser sebuah tanggal ISO sekian hari, tanpa melewati zona waktu peladen. */
export function geserHari(iso: string, hari: number): string {
  const [t, b, h] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(t, b - 1, h + hari))
  return d.toISOString().slice(0, 10)
}


export interface BahanSusun {
  jenis: 'harian' | 'mingguan'
  hari: string
  awalPeriode: string
  akhirPeriode: string
  ikhtisar: any
  pembanding: any
  rincian: any
  beritaPeriode: any[]
  unitInduk: any[]
  total: number
  negatif: number
  mulai: number
  /** Nama kanwil untuk laporan wilayah; kosong untuk laporan nasional. */
  wilayah?: string
}

export async function susunLaporan(bahan: BahanSusun) {
  const { jenis, hari, awalPeriode, akhirPeriode, ikhtisar, pembanding, rincian,
    beritaPeriode, unitInduk, total, negatif, mulai } = bahan
  const wilayah = String(bahan.wilayah ?? '').trim()
  const akhiranBerkas = wilayah
    ? `-${wilayah.replace(/^Kantor Wilayah Ditjenpas\s*/i, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
    : ''


  /*
     Lembar infografis. Kegagalannya TIDAK menggagalkan laporan.

     Alasannya sama dengan alasan penyusun PDF dipisah dari telegram-kirim:
     bagian yang paling baru dan paling rumit tidak boleh bisa mematikan
     jalur yang selama ini bekerja. Bila penggambar lembar melempar galat —
     satu bentuk SVG yang belum ditangani, satu provinsi tanpa bentuk —
     yang hilang hanya halaman pertamanya; uraian negatifnya tetap terkirim,
     dan sebabnya ikut dilaporkan pada jawaban supaya tidak diam-diam hilang
     berminggu-minggu.
  */
  let svgLembar = ''
  let galatLembar: string | null = null
  try {
    const model = susunInfografis({
      berita: beritaPeriode,
      unit: unitInduk,
      mulai: awalPeriode,
      selesai: akhirPeriode,
      jenis,
      indukProvinsi: PROVINSI_INDUK,
    })
    svgLembar = svgInfografis(model, {
      batas: BATAS, daratan: DARATAN, tetangga: TETANGGA, provinsi: PROVINSI,
    })
  } catch (galat) {
    galatLembar = galat instanceof Error ? galat.message : String(galat)
    console.error('Lembar infografis gagal disusun:', galatLembar)
  }

  const namaJenis = jenis === 'mingguan' ? 'Mingguan' : 'Harian'
  const nomor = jenis === 'mingguan' ? nomorMingguan(awalPeriode, akhirPeriode) : nomorLaporan(hari)
  const judulPeriode = jenis === 'mingguan'
    ? `${tanggalPanjang(awalPeriode)} - ${tanggalPanjang(akhirPeriode)}`
    : tanggalPanjang(hari)

  const pdf = await susunPdf({
    hari: judulPeriode,
    nomor,
    dibuat: `${tanggalPanjang(hariIniWib())} ${new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(11, 16)}`,
    ikhtisar,
    pembanding,
    rincian,
    svgLembar,
    wilayah,
  })

  const namaBerkas = jenis === 'mingguan'
    ? `Laporan-Mingguan-Trans-Siber-PAS${akhiranBerkas}-${awalPeriode}_sd_${akhirPeriode}.pdf`
    : `Laporan-Harian-Trans-Siber-PAS${akhiranBerkas}-${hari}.pdf`
  const keterangan = amankanTeks(
    `Laporan ${namaJenis}${wilayah ? ` ${wilayah}` : ''} ${judulPeriode} - ${negatif} dari ${total} publikasi bersentimen negatif, `
    + `diuraikan menurut kelompok isu.`,
  )

  const ringkas = {
    ok: true,
    hari,
    nomor,
    jenis,
    wilayah: wilayah || null,
    periode: { mulai: awalPeriode, selesai: akhirPeriode },
    angka: {
      total,
      negatif,
      diambil: Number(rincian?.diambil ?? 0),
      peristiwa: pdf.peristiwa,
    },
    lampiran: { nama: namaBerkas, halaman: pdf.halaman, bita: pdf.bita, lembar: pdf.lembar },
    ...(galatLembar ? { galat_lembar: galatLembar } : {}),
    durasi_ms: Date.now() - mulai,
  }

  return { pdf, namaBerkas, keterangan, ringkas }
}

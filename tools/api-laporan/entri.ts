/**
 * Sumber fungsi peladen Vercel: /api/laporan-harian
 *
 * Dirangkai menjadi web/api/laporan-harian.mjs oleh tools/susun-api-laporan.mjs.
 * Jangan menyunting berkas hasil rangkaian; sunting berkas ini atau modul di
 * supabase/functions/laporan-harian/.
 *
 * Alurnya:
 *   pg_cron (05.30 WIB) → public.kirim_laporan_berkala() menghimpun bahan
 *   laporan di dalam basis data → POST ke sini bersama tajuk x-sync-token dari
 *   Vault → di sini PDF disusun → diteruskan ke Edge Function telegram-kirim,
 *   yang memeriksa token itu dan mengirimkan PDF lewat bot.
 *
 * Fungsi ini tidak memegang kunci apa pun. Token yang datang dari basis data
 * hanya diteruskan; yang menilai sah atau tidaknya adalah telegram-kirim.
 */

import { susunLaporan, tanggalPanjang } from '../../supabase/functions/laporan-harian/susun.ts'

const URL_DB = 'https://iprsfkuunuiepxjfyjmw.supabase.co'
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/

function jawab(isi: unknown, status = 200): Response {
  return new Response(JSON.stringify(isi, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

async function teruskan(token: string, badan: Record<string, unknown>) {
  const r = await fetch(`${URL_DB}/functions/v1/telegram-kirim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-sync-token': token },
    body: JSON.stringify(badan),
  })
  const isi = await r.json().catch(() => ({}))
  return { status: r.status, ...isi }
}

export async function GET() {
  return jawab({ ok: true, pesan: 'Penyusun laporan harian Trans-Siber PAS siap. Gunakan POST.' })
}

export async function POST(permintaan: Request) {
  const mulai = Date.now()
  const token = permintaan.headers.get('x-sync-token') ?? ''
  if (!token) return jawab({ ok: false, pesan: 'Tajuk x-sync-token wajib ada.' }, 401)

  let b: any
  try { b = await permintaan.json() } catch { return jawab({ ok: false, pesan: 'Badan permintaan bukan JSON.' }, 400) }

  const jenis = b?.jenis === 'mingguan' ? 'mingguan' : 'harian'
  const hari = String(b?.hari ?? '')
  const awal = String(b?.awal ?? hari)
  if (!POLA_TANGGAL.test(hari) || !POLA_TANGGAL.test(awal)) {
    return jawab({ ok: false, pesan: 'Tanggal laporan tidak dikenali.' }, 400)
  }

  const snapshot = b?.snapshot ?? {}
  const ikhtisar = snapshot?.ikhtisar ?? {}
  const pembanding = snapshot?.pembanding ?? {}
  const total = Number(ikhtisar.total ?? 0)
  const negatif = Number(ikhtisar.negatif ?? 0)
  const pesan = String(b?.pesan ?? '')
  const oleh = String(b?.oleh ?? 'Penjadwal Harian')
  const kirim = b?.kirim !== false
  const tujuan: string[] = Array.isArray(b?.tujuan)
    ? [...new Set(b.tujuan.map((t: unknown) => String(t ?? '').trim()).filter(Boolean))] as string[]
    : []

  try {
    let dokumen: Array<Record<string, string>> = []
    let ringkas: Record<string, unknown> = { ok: true, hari, jenis, wilayah: b?.wilayah ?? null, angka: { total, negatif } }

    // Hari tanpa publikasi: pesan ringkas tetap terkirim, tanpa lampiran.
    if (total > 0) {
      const hasil = await susunLaporan({
        jenis, hari, awalPeriode: awal, akhirPeriode: hari, ikhtisar, pembanding,
        rincian: b?.rincian ?? {}, beritaPeriode: Array.isArray(b?.berita) ? b.berita : [],
        unitInduk: Array.isArray(b?.unit) ? b.unit : [], total, negatif, mulai,
        wilayah: String(b?.wilayah ?? ''),
      })
      ringkas = hasil.ringkas as Record<string, unknown>
      dokumen = [{ nama: hasil.namaBerkas, isi_base64: hasil.pdf.base64, keterangan: hasil.keterangan }]
      if (!kirim) return jawab({ ...ringkas, terkirim: false, pdf_base64: hasil.pdf.base64 })
    } else if (!kirim) {
      return jawab({ ...ringkas, terkirim: false, alasan: 'tidak ada publikasi pada tanggal ini' })
    }

    const teks = pesan || `<b>Laporan ${jenis === 'mingguan' ? 'Mingguan' : 'Harian'} Trans-Siber PAS</b>\n${tanggalPanjang(hari)}`
    const dasar = { aksi: 'kirim', jenis: 'laporan', pemicu: 'scheduled', oleh, teks, dokumen }

    // Tanpa daftar tujuan, telegram-kirim memakai seluruh grup aktif.
    const kiriman = tujuan.length
      ? await Promise.all(tujuan.map((chat_id) => teruskan(token, { ...dasar, chat_id })))
      : [await teruskan(token, dasar)]

    const ditolak = kiriman.find((k) => k.status === 401 || k.status === 403)
    return jawab({ ...ringkas, telegram: kiriman, durasi_ms: Date.now() - mulai }, ditolak ? 401 : 200)
  } catch (galat) {
    const pesanGalat = galat instanceof Error ? galat.message : String(galat)
    console.error(galat)
    return jawab({ ok: false, pesan: pesanGalat, durasi_ms: Date.now() - mulai }, 500)
  }
}

export const maxDuration = 60

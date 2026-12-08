/**
 * Peta Sebaran Kerawanan.
 *
 * Menggambar seluruh Lapas, Rutan, LPKA, dan Bapas di Indonesia pada satu layar,
 * diwarnai menurut keadaan pemberitaan masing-masing. Pertanyaan yang
 * dijawabnya tidak bisa dijawab tabel: di mana persoalannya menumpuk. Sepuluh
 * unit rawan yang tersebar dari Aceh sampai Papua dan sepuluh unit rawan yang
 * seluruhnya berada di satu provinsi terbaca sama persis di dalam tabel, dan
 * sama sekali berbeda artinya.
 *
 * Lima keputusan yang menentukan isi berkas ini:
 *
 *   Petanya digambar sendiri sebagai SVG, tanpa satu pun pustaka luar dan tanpa
 *   ubin dari peladen mana pun. Aturan proyek melarangnya, dan larangan itu ada
 *   sebabnya: peta yang bergantung pada peladen luar akan kosong justru di
 *   jaringan kantor yang memblokirnya. Garis pantainya tersimpan di dalam repo
 *   sebagai lib/peta-indonesia.js.
 *
 *   Warna titik ditentukan lib/hitung.js, bukan berkas ini. Warna pada peta
 *   adalah pernyataan — siapa pun yang melihat titik merah menyimpulkan ada
 *   yang gawat — dan pernyataan itu harus memakai aturan yang sama dengan
 *   seluruh angka lain di sistem ini.
 *
 *   Ketidakpastian koordinatnya dinyatakan di layar, bukan disembunyikan.
 *   Sebagian besar unit masih memakai titik pusat kota, bukan alamat gedung.
 *   Peta yang tidak mengatakannya mengundang pembacanya menyimpulkan jarak
 *   antarunit dari sesuatu yang tidak pernah dimaksudkan untuk itu.
 *
 *   Menggeser dan memperbesar tidak menggambar ulang halaman. Kotak pandang
 *   diubah langsung pada simpul SVG-nya, satu atribut per bingkai gambar.
 *   Menggambar ulang seluruh halaman untuk setiap putaran roda tetikus berarti
 *   531 lingkaran dibuang dan dibuat lagi enam puluh kali sedetik — dan setiap
 *   animasi yang sedang berjalan mati di tengah jalan setiap kali itu terjadi.
 *
 *   Geraknya menjawab pertanyaan, bukan menghias. Titik mekar dari barat ke
 *   timur sekali saja saat data induk sampai, sehingga mata tahu petanya baru
 *   selesai dimuat, bukan sisa tampilan tadi. Denyut hanya diberikan kepada
 *   unit berkategori kritis — kalau semuanya berdenyut, tidak ada yang
 *   berdenyut. Perpindahan kotak pandang diberi peralihan supaya pembacanya
 *   tidak kehilangan letak: peta yang melompat memaksa orang mencari lagi di
 *   mana tadi ia berada. Semuanya padam ketika perangkat meminta gerak
 *   dikurangi.
 *
 * Peningkatan 8 Desember 2026 ("peta level maksimal"). Semua yang di atas
 * tetap berlaku; yang ditambahkan:
 *
 *   Empat lapisan baca: Titik (kerawanan per unit), Gelembung (besar titik
 *   sebanding jumlah berita), Panas (kepadatan pemberitaan negatif dan
 *   mendesak), dan Provinsi (koroplet per provinsi). Satu peta, empat
 *   pertanyaan: di mana unitnya, seberapa ramai, di mana menumpuk, provinsi
 *   mana yang paling berat.
 *
 *   Ukuran yang bisa dipilih (kerawanan, berita negatif, seluruh berita,
 *   berita mendesak) dan rentang waktu (24 jam sampai seluruh arsip).
 *
 *   Linimasa 30 hari yang bisa diputar: jendela tujuh hari yang bergeser hari
 *   demi hari, dengan histogram harian di bawah penggesernya. Lapisan
 *   diperbarui di tempat, tanpa menggambar ulang halaman.
 *
 *   Batas provinsi, label nama unit saat diperbesar, peta mini penunjuk
 *   letak, koordinat kursor, cincin biru untuk unit yang diberitakan dalam
 *   24 jam terakhir, layar penuh, dan unduh peta sebagai gambar PNG.
 *
 *   Masih tanpa pustaka dan ubin luar: semuanya SVG yang digambar sendiri.
 */

import { kartu, keping, pesanSistem, roti } from '../ui/komponen.js'
import { amankan, angka, ringkas, jarakWaktu, nadaUrgensi } from '../lib/format.js'
import { ikon } from '../lib/ikon.js'
import { ambil, pesanRamah } from '../lib/api.js'
import { KERAWANAN, tingkatKerawanan, dasar } from '../lib/hitung.js'
import { ember } from '../lib/sentimen.js'
import { belumTerpetakan } from '../lib/unit-terpetakan.js'
import { adalahEksternal } from '../lib/peran.js'
import { BATAS, DARATAN, TETANGGA } from '../lib/peta-indonesia.js'
import { PROVINSI, bentukProvinsi } from '../lib/peta-provinsi.js'
import { kurangiGerak } from '../lib/gerak.js'

/** Jenis unit yang digambar: seluruh jenis UPT pada data induk. */
const JENIS = ['Lapas', 'Rutan', 'LPKA', 'Bapas']

/**
 * Warna tiap tingkat kerawanan: satu deret yang menua dari hijau ke merah.
 * Unit tanpa pemberitaan diberi abu-abu: keadaan yang berbeda jenisnya.
 */
const WARNA = {
  terang: { kritis: '#A81E0E', rawan: '#C0754A', waspada: '#C9A227', aman: '#1F6B50', sepi: '#9AA4B2' },
  gelap: { kritis: '#FF7B62', rawan: '#E39A63', waspada: '#E2C15C', aman: '#3FC79B', sepi: '#5E6A7A' },
}

/** Enam anak tangga koroplet provinsi, dari tanpa berita sampai paling berat. */
const TANGGA = {
  terang: ['#EEF2F7', '#FBE3D3', '#F6C0A0', '#EC8C66', '#D4553B', '#A81E0E'],
  gelap: ['#1E2A3E', '#3B2B37', '#5F3138', '#8E3B34', '#C6503B', '#FF7B62'],
}

const LAPISAN = [
  { kode: 'titik', label: 'Titik', ket: 'Warna titik menurut tingkat kerawanan unit.' },
  { kode: 'gelembung', label: 'Gelembung', ket: 'Besar titik sebanding dengan nilai ukuran yang dipilih.' },
  { kode: 'panas', label: 'Panas', ket: 'Kepadatan pemberitaan: makin merah, makin menumpuk.' },
  { kode: 'provinsi', label: 'Provinsi', ket: 'Provinsi diwarnai menurut jumlah nilai ukuran seluruh unitnya.' },
]

const METRIK = {
  kerawanan: 'Kerawanan (negatif + mendesak)',
  negatif: 'Berita negatif',
  semua: 'Seluruh berita',
  mendesak: 'Berita mendesak',
}

const RENTANG = [
  { kode: 'semua', label: 'Semua', ms: null },
  { kode: '24j', label: '24 jam', ms: 86_400_000 },
  { kode: '7h', label: '7 hari', ms: 7 * 86_400_000 },
  { kode: '30h', label: '30 hari', ms: 30 * 86_400_000 },
  { kode: '90h', label: '90 hari', ms: 90 * 86_400_000 },
]

/** Panjang linimasa dan lebar jendelanya, dalam hari. */
const HARI_LINIMASA = 30
const JENDELA_LINIMASA = 7

/** Lebar kepulauan dalam derajat; dipakai sebagai acuan perbesaran 1×. */
const BENTANG = BATAS.maxLon - BATAS.minLon

/** Kotak pandang tersempit tanpa peta dasar, dalam derajat bujur (±220 km). */
const ZUM_MAKS = 2

/**
 * Peta dasar dari ubin luar (8 Desember 2026, atas permintaan pemilik sistem).
 *
 * Sampai tanggal itu peta ini sengaja tidak memakai ubin dari peladen mana pun.
 * Pilihan "Polos" mempertahankan cara itu dan tetap menjadi sandaran: bila
 * ubin tidak terjangkau dari jaringan kantor, garis pantai sendiri muncul
 * kembali. Seluruh lapisan berasal dari satu peladen (Esri ArcGIS Online),
 * supaya hanya satu ranah yang perlu dibuka di Content-Security-Policy.
 *
 * Ubin berproyeksi Web Mercator, sedangkan peta ini memakai bujur-lintang
 * apa adanya. Setiap ubin karena itu ditempatkan pada rentang lintang
 * sebenarnya (tepi atas dan bawahnya dihitung dari rumus Mercator), sehingga
 * pergeserannya hanya terjadi di dalam satu ubin dan tidak terlihat.
 */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/'
const PETA_DASAR = [
  { kode: 'polos', label: 'Polos', lapis: [], ket: 'Garis pantai bawaan, tanpa sambungan ke peladen luar.' },
  { kode: 'jalan', label: 'Jalan', lapis: ['World_Street_Map'], maks: 19,
    atribusi: 'Peta dasar © Esri, HERE, Garmin, USGS, kontributor OpenStreetMap' },
  { kode: 'satelit', label: 'Satelit', lapis: ['World_Imagery'], maks: 19, citra: true,
    atribusi: 'Citra © Esri, Maxar, Earthstar Geographics' },
  { kode: 'hibrida', label: 'Satelit + Jalan', maks: 19, citra: true,
    lapis: ['World_Imagery', 'Reference/World_Transportation', 'Reference/World_Boundaries_and_Places'],
    atribusi: 'Citra dan rujukan © Esri, Maxar, Earthstar Geographics, HERE, Garmin' },
  { kode: 'topo', label: 'Topografi', lapis: ['World_Topo_Map'], maks: 19,
    atribusi: 'Peta dasar © Esri, HERE, Garmin, FAO, NOAA, USGS' },
  { kode: 'gelap', label: 'Gelap', lapis: ['Canvas/World_Dark_Gray_Base', 'Canvas/World_Dark_Gray_Reference'], maks: 16, citra: true,
    atribusi: 'Peta dasar © Esri, HERE, Garmin' },
]

function petaDasar() {
  return PETA_DASAR.find((d) => d.kode === keadaanPeta.dasar) || PETA_DASAR[0]
}

/** Dengan peta dasar, peta boleh diperbesar sampai skala jalan (±1 km). */
function zumMaks() {
  return petaDasar().lapis.length ? 0.008 : ZUM_MAKS
}

function dasarTersimpan() {
  try {
    const k = localStorage.getItem('peta-dasar')
    if (PETA_DASAR.some((d) => d.kode === k)) return k
  } catch { /* penyimpanan peramban tidak tersedia */ }
  return 'jalan'
}

/* Rumus ubin Web Mercator (lon/lat dalam derajat). */
const ubinX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z)
const ubinY = (lat, z) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}
const lonUbin = (x, z) => (x / 2 ** z) * 360 - 180
const latUbin = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/** Di bawah lebar pandang ini (derajat) label nama unit mulai tampil. */
const LEBAR_LABEL = 9

const DURASI_PINDAH = 560

/** Panjang batang skala yang dianggap "bulat" oleh mata. */
const PANJANG_SKALA = [0.1, 0.25, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2000, 4000]

const IKON_PUTAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>'
const IKON_JEDA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>'
const IKON_PENUH = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'
const IKON_KECIL = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>'

function gelap() {
  const stempel = document.documentElement.dataset.tema
  if (stempel === 'gelap') return true
  if (stempel === 'terang') return false
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function warna(kode) {
  return (gelap() ? WARNA.gelap : WARNA.terang)[kode] || WARNA.terang.sepi
}

function warnaTangga(i) {
  return (gelap() ? TANGGA.gelap : TANGGA.terang)[i]
}

/** Keadaan halaman, bertahan selama sesi supaya saringan tidak hilang. */
const keadaanPeta = {
  dimuat: false,
  galat: null,
  unit: [],
  kanwil: 'Seluruh Indonesia',
  jenis: 'Semua jenis',
  hanyaBermasalah: false,
  /** Tingkat kerawanan yang dipadamkan lewat legenda. */
  sembunyi: new Set(),
  /** Kata pencarian; meredupkan titik yang tidak cocok, bukan membuangnya. */
  cari: '',
  /** Unit yang sedang dibuka pada panel samping. */
  dipilih: null,
  /** Provinsi yang sedang dibuka pada panel samping. */
  provinsi: null,
  /** Halaman berita tujuan tombol "Lihat semua berita": pusat atau wilayah. */
  keBerita: 'berita',
  /** Kotak pandang SVG: [x, y, lebar, tinggi] dalam derajat. */
  pandang: null,
  /** Mekar barat-ke-timur hanya sekali, pada tampilan pertama sesudah data sampai. */
  sudahMekar: false,
  lapisan: 'titik',
  metrik: 'kerawanan',
  rentang: 'semua',
  batasProvinsi: true,
  label: true,
  linimasa: { aktif: false, hari: HARI_LINIMASA - 1, main: false },
  penuh: false,
  dasar: dasarTersimpan(),
}

/** Waktu mekar terakhir; penggambaran ulang dasbor tidak mengulang sapuannya. */
let terakhirMekar = 0

const PANDANG_AWAL = () => [
  BATAS.minLon - 0.6,
  -BATAS.maxLat - 0.6,
  (BATAS.maxLon - BATAS.minLon) + 1.2,
  (BATAS.maxLat - BATAS.minLat) + 1.2,
]

const ASPEK = () => PANDANG_AWAL()[3] / PANDANG_AWAL()[2]

/** Sebaran panas menyempit saat diperbesar, supaya tidak menutup seluruh layar. */
function faktorPanas(lebar) {
  return Math.max(0.01, Math.min(1, Math.sqrt(lebar / BENTANG)))
}

/** Jari-jari titik untuk sebuah lebar kotak pandang. */
function jariUntuk(lebar) {
  // Batas atas sebanding lebar pandang: pada skala jalan titik tetap
  // berukuran sekitar sepuluh piksel, tidak menutupi layar.
  return Math.min(0.14 * Math.sqrt(lebar / BENTANG), lebar * 0.012)
}

/** Mengembalikan kotak pandang ke dalam batas peta, dengan nisbah sisi tetap. */
function dalamBatas([x, y, l]) {
  const penuh = PANDANG_AWAL()
  const lebar = Math.min(penuh[2], Math.max(zumMaks(), l))
  const tinggi = lebar * ASPEK()
  // Saat diperbesar, pusat pandangan boleh sampai ke tepi kotak Indonesia,
  // supaya unit di ujung (Banda Aceh, Merauke) bisa berada di tengah layar.
  const longgar = lebar < penuh[2] * 0.6 ? 0.5 : 0
  return [
    Math.min(Math.max(x, penuh[0] - lebar * longgar), penuh[0] + penuh[2] - lebar * (1 - longgar)),
    Math.min(Math.max(y, penuh[1] - tinggi * longgar), penuh[1] + penuh[3] - tinggi * (1 - longgar)),
    lebar,
    tinggi,
  ]
}

/** Kotak pandang yang memuat seluruh unit yang diberikan, dengan tepi. */
function pandangMemuat(daftar, tepi = 1.2) {
  if (!daftar.length) return PANDANG_AWAL()
  const lonMin = Math.min(...daftar.map((u) => u.lon)) - tepi
  const lonMaks = Math.max(...daftar.map((u) => u.lon)) + tepi
  const yMin = Math.min(...daftar.map((u) => -u.lat)) - tepi
  const yMaks = Math.max(...daftar.map((u) => -u.lat)) + tepi
  const lebar = Math.max(lonMaks - lonMin, (yMaks - yMin) / ASPEK(), 2.6)
  return dalamBatas([
    (lonMin + lonMaks) / 2 - lebar / 2,
    (yMin + yMaks) / 2 - (lebar * ASPEK()) / 2,
    lebar,
  ])
}

function pandangDiTitik(x, y, lebar) {
  return dalamBatas([x - lebar / 2, y - (lebar * ASPEK()) / 2, lebar])
}

/* ------------------------------------------------------------- waktu */

function waktuBerita(b) {
  const t = Date.parse(b?.created_at || b?.tanggal_publikasi || '')
  return Number.isNaN(t) ? null : t
}

/** Akhir hari ke-i linimasa (0 = 29 hari lalu, 29 = hari ini), waktu perangkat. */
function akhirHari(i) {
  const d = new Date()
  d.setHours(24, 0, 0, 0)
  return d.getTime() - (HARI_LINIMASA - 1 - i) * 86_400_000
}

function tanggalPendek(ms) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' }).format(new Date(ms))
}

/** Jendela waktu yang berlaku: [awal, akhir] dalam ms, atau null untuk seluruh arsip. */
function jendela() {
  const lm = keadaanPeta.linimasa
  if (lm.aktif) {
    const akhir = akhirHari(lm.hari)
    return [akhir - JENDELA_LINIMASA * 86_400_000, akhir]
  }
  const r = RENTANG.find((x) => x.kode === keadaanPeta.rentang)
  return r?.ms ? [Date.now() - r.ms, Date.now() + 60_000] : null
}

function teksJendela() {
  const j = jendela()
  if (!j) return 'seluruh arsip'
  if (keadaanPeta.linimasa.aktif) return `${tanggalPendek(j[0])} – ${tanggalPendek(j[1] - 1)}`
  return RENTANG.find((x) => x.kode === keadaanPeta.rentang)?.label.toLowerCase() || ''
}

function beritaDalamJendela(berita) {
  const j = jendela()
  if (!j) return berita
  return berita.filter((b) => {
    const t = waktuBerita(b)
    return t != null && t >= j[0] && t < j[1]
  })
}

/* --------------------------------------------------------------- gambar */

/** Membalik tanda lintang pada sebuah jalur (Y SVG turun, lintang naik). */
const jalurBalik = new Map()
function balik(d) {
  const tersimpan = jalurBalik.get(d)
  if (tersimpan) return tersimpan
  const hasil = d.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_, huruf, lon, lat) =>
    `${huruf}${lon} ${-Number(lat)}`)
  jalurBalik.set(d, hasil)
  return hasil
}

/** Bentuk provinsi yang sudah dibalik, plus kotak pembatasnya, dihitung sekali. */
let bentukCache = null
function bentuk() {
  if (bentukCache) return bentukCache
  bentukCache = PROVINSI.map((p) => {
    let minLon = 999; let maxLon = -999; let minLat = 999; let maxLat = -999
    for (const j of p.jalur) {
      for (const m of j.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) {
        const lon = Number(m[1]); const lat = Number(m[2])
        if (lon < minLon) minLon = lon
        if (lon > maxLon) maxLon = lon
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
      }
    }
    return { nama: p.nama, pusat: p.pusat, d: p.jalur.map(balik).join(''), kotak: { minLon, maxLon, minLat, maxLat } }
  })
  return bentukCache
}

function jaring() {
  const [x, y, l, t] = PANDANG_AWAL()
  const garis = []
  for (let lon = 95; lon <= 145; lon += 5) {
    garis.push(`<line x1="${lon}" y1="${y.toFixed(2)}" x2="${lon}" y2="${(y + t).toFixed(2)}"/>`)
  }
  for (let lat = -10; lat <= 5; lat += 5) {
    garis.push(`<line class="${lat === 0 ? 'khatulistiwa' : ''}"
      x1="${x.toFixed(2)}" y1="${-lat}" x2="${(x + l).toFixed(2)}" y2="${-lat}"/>`)
  }
  return garis.join('')
}

/**
 * Unit yang koordinatnya berimpit (8 Desember 2026).
 *
 * Sebagian besar koordinat masih titik pusat kota, sehingga Lapas, Rutan, dan
 * Bapas di satu kota jatuh pada titik yang persis sama. Titik yang tergambar
 * terakhir menutupi yang lain: label bertuliskan Lapas, yang tertekan Bapas.
 * Unit berimpit kini disebar melingkar di sekitar titik aslinya. Jarak
 * sebarnya dinyatakan dalam kelipatan jari-jari titik (--dx, --dy), jadi
 * tetap terpisah di perbesaran berapa pun; titik asli ditandai pusat kecil.
 */
function sebarBerimpit(daftar) {
  const kelompok = new Map()
  for (const u of daftar) {
    const kunci = `${u.lat.toFixed(3)},${u.lon.toFixed(3)}`
    const isi = kelompok.get(kunci) || []
    isi.push(u)
    kelompok.set(kunci, isi)
  }
  for (const isi of kelompok.values()) {
    if (isi.length < 2) { isi[0].dx = 0; isi[0].dy = 0; isi[0].kembar = []; continue }
    isi.sort((a, b) => String(a.nama).localeCompare(String(b.nama)))
    const n = isi.length
    const r = Math.max(2.4, n * 0.62)
    isi.forEach((u, i) => {
      const sudut = -Math.PI / 2 + (i * 2 * Math.PI) / n
      u.dx = Number((r * Math.cos(sudut)).toFixed(3))
      u.dy = Number((r * Math.sin(sudut)).toFixed(3))
      u.kembar = isi.filter((x) => x !== u).map((x) => x.nama)
    })
  }
  return daftar
}

/** Gaya geser untuk unit berimpit; kosong bila tidak berimpit. */
function geser(u) {
  return u.dx || u.dy ? `--dx:${u.dx};--dy:${u.dy};` : ''
}

function lapisanPusat(titik) {
  const sudah = new Set()
  return titik.filter((u) => u.kembar?.length).map((u) => {
    const kunci = `${u.lat.toFixed(3)},${u.lon.toFixed(3)}`
    if (sudah.has(kunci)) return ''
    sudah.add(kunci)
    return `<circle cx="${u.lon}" cy="${-u.lat}"/>`
  }).join('')
}

function cincin(u) {
  if (!u) return ''
  return `
    <circle class="cincin-luar" cx="${u.lon}" cy="${-u.lat}" style="${geser(u)}"/>
    <circle class="cincin-dalam" cx="${u.lon}" cy="${-u.lat}" style="${geser(u)}"/>`
}

/* ------------------------------------------------------------ nilai */

/** Nilai ukuran pilihan untuk satu unit. */
function nilai(u, metrik = keadaanPeta.metrik) {
  if (metrik === 'negatif') return u.neg
  if (metrik === 'semua') return u.inti.length
  if (metrik === 'mendesak') return u.desak
  return u.neg + 2 * u.desak
}

/** Besar gelembung: kerawanan memakai jumlah berita, warnanya sudah membawa tingkat. */
function nilaiGelembung(u) {
  return keadaanPeta.metrik === 'kerawanan' ? u.inti.length : nilai(u)
}

function maksimum(daftar, f) {
  let m = 0
  for (const u of daftar) { const v = f(u); if (v > m) m = v }
  return m
}

/** Jumlah per provinsi (bentuk Natural Earth), dari titik yang sedang tampil. */
function perProvinsi(titik) {
  const peta = new Map()
  for (const u of titik) {
    const kunci = bentukProvinsi(u.provinsi)
    if (!kunci) continue
    const p = peta.get(kunci) || { nama: kunci, unit: [], nilai: 0, berita: 0, neg: 0, desak: 0, gawat: 0 }
    p.unit.push(u)
    p.nilai += nilai(u)
    p.berita += u.inti.length
    p.neg += u.neg
    p.desak += u.desak
    if (['kritis', 'rawan'].includes(u.tingkat.kode)) p.gawat += 1
    peta.set(kunci, p)
  }
  return peta
}

function anakTangga(v, maks) {
  if (!v || !maks) return 0
  return Math.max(1, Math.min(5, Math.ceil((v / maks) * 5)))
}

/* ------------------------------------------------------------ lapisan */

function lapisanProvinsi(titik) {
  const mode = keadaanPeta.lapisan === 'provinsi'
  if (!mode && !keadaanPeta.batasProvinsi) return ''
  const agregat = mode ? perProvinsi(titik) : null
  const maks = agregat ? maksimum([...agregat.values()], (p) => p.nilai) : 0
  return bentuk().map((p) => {
    const a = agregat?.get(p.nama)
    const gaya = mode ? ` style="fill:${warnaTangga(anakTangga(a?.nilai || 0, maks))}"` : ''
    const pilih = keadaanPeta.provinsi === p.nama ? ' terpilih' : ''
    return `<path class="prov${pilih}" data-prov="${amankan(p.nama)}" d="${p.d}"${gaya}/>`
  }).join('')
}

function lapisanPanas(titik) {
  if (keadaanPeta.lapisan !== 'panas') return ''
  const berbobot = titik.filter((u) => nilai(u) > 0)
  const maks = maksimum(berbobot, nilai)
  // Yang paling ringan digambar dulu, supaya yang berat tidak tertutup.
  return berbobot
    .sort((a, b) => nilai(a) - nilai(b))
    .map((u) => {
      const k = Math.sqrt(nilai(u) / maks)
      const r = 0.45 + 1.7 * k
      return `<circle cx="${u.lon}" cy="${-u.lat}" r="${r.toFixed(3)}" style="--pr:${r.toFixed(3)}"
        fill="url(#peta-panas-grad)" fill-opacity="${(0.3 + 0.6 * k).toFixed(2)}"/>`
    }).join('')
}

function lapisanDenyut(titik, jari) {
  const berdenyut = titik.filter((u) => u.tingkat.kode === 'kritis')
  return berdenyut.map((u, i) => `
    <circle cx="${u.lon}" cy="${-u.lat}" r="${jari.toFixed(4)}"
            style="${geser(u)}animation-delay:${(i % 6) * 430}ms"/>`).join('')
}

function lapisanBaru(titik, jari) {
  return titik.filter((u) => u.baru).map((u, i) => `
    <circle cx="${u.lon}" cy="${-u.lat}" r="${jari.toFixed(4)}"
            style="${geser(u)}animation-delay:${(i % 5) * 380}ms"/>`).join('')
}

function skalaTitik(titik) {
  // Pada lapisan titik, unit yang diberitakan sedikit dibesarkan supaya tidak
  // tenggelam di antara ratusan titik abu-abu.
  if (keadaanPeta.lapisan === 'titik') return (u) => (u.tingkat.kode === 'sepi' ? 0.9 : 1.6)
  if (keadaanPeta.lapisan !== 'gelembung') return () => 1
  const maks = maksimum(titik, nilaiGelembung)
  return (u) => {
    const v = nilaiGelembung(u)
    return v > 0 && maks ? 1.25 + 4.4 * Math.sqrt(v / maks) : 0.75
  }
}

function lapisanTitik(titik, jari, mekar) {
  const skala = skalaTitik(titik)
  // Gelembung besar digambar lebih dulu supaya yang kecil tetap bisa ditekan.
  const urut = keadaanPeta.lapisan === 'gelembung'
    ? [...titik].sort((a, b) => skala(b) - skala(a))
    : titik
  return urut.map((u) => {
    const s = skala(u)
    return `
      <circle class="t-${u.tingkat.kode}" cx="${u.lon}" cy="${-u.lat}" r="${(jari * s).toFixed(4)}"
              fill="${warna(u.tingkat.kode)}"
              style="${geser(u)}--tunda:${mekar ? Math.round(((u.lon - BATAS.minLon) / BENTANG) * 560) : 0}ms;--skala:${s.toFixed(3)}"
              data-unit="${amankan(u.nama)}" data-skala="${s.toFixed(3)}"
              tabindex="0" role="button"
              aria-label="${amankan(u.nama)} — ${amankan(u.tingkat.label)}, ${angka(u.inti.length)} berita"/>`
  }).join('')
}

function namaPendek(nama) {
  return ringkas(String(nama || '')
    .replace(/^Lembaga Pemasyarakatan/i, 'Lapas')
    .replace(/^Rumah Tahanan Negara/i, 'Rutan')
    .replace(/^Balai Pemasyarakatan/i, 'Bapas')
    .replace(/\s+Kelas\s+[IV]+[AB]?\s+/i, ' '), 30)
}

/**
 * Skala kelompok label untuk satu lebar pandang, dibulatkan ke pangkat sepuluh.
 * Chrome menggambar huruf berukuran jauh di bawah satu satuan dengan rusak,
 * jadi koordinat label dibagi skala ini dan kelompoknya diperkecil kembali.
 */
function skalaLabel(lebar) {
  return 10 ** Math.floor(Math.log10(Math.max(1e-6, lebar * 0.017)))
}

function lapisanLabel(titik, k = skalaLabel(keadaanPeta.pandang[2])) {
  if (!keadaanPeta.label) return ''
  // Unit tanpa berita ikut diberi label, tetapi baru tampil pada skala kota.
  return titik.map((u) => `
    <text x="${(u.lon / k).toFixed(3)}" y="${(-u.lat / k).toFixed(3)}" data-lon="${u.lon}" data-lat="${u.lat}"
          class="l-${u.tingkat.kode}" style="${geser(u)}">${amankan(namaPendek(u.nama))}</text>`).join('')
}

/** SVG lengkap. Lintang dibalik tandanya, bukan lewat transformasi kelompok. */
function svgPeta(titik) {
  const [x, y, l, t] = keadaanPeta.pandang
  const jari = jariUntuk(l)
  const mekar = !keadaanPeta.sudahMekar && !kurangiGerak()
  const dipilih = keadaanPeta.dipilih ? titik.find((u) => u.nama === keadaanPeta.dipilih) : null

  return `
    <svg class="peta-svg mode-${keadaanPeta.lapisan}${l < LEBAR_LABEL ? ' dekat' : ''}${l < 1.6 ? ' dekat-sekali' : ''}${petaDasar().citra ? ' citra' : ''}"
         viewBox="${x} ${y} ${l} ${t}" role="img"
         style="--jari:${jari.toFixed(4)};--teks:${(l * 0.017).toPrecision(4)};--ks:${skalaLabel(l)};--pf:${faktorPanas(l).toFixed(3)}"
         aria-label="Peta sebaran ${angka(titik.length)} unit pemasyarakatan di Indonesia"
         preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="peta-panas-grad">
          <stop offset="0%" class="panas-1"/>
          <stop offset="38%" class="panas-2"/>
          <stop offset="100%" class="panas-3"/>
        </radialGradient>
      </defs>
      <g class="peta-dasar" aria-hidden="true"></g>
      <g class="peta-jaring" aria-hidden="true">${jaring()}</g>
      <g class="peta-tetangga">${TETANGGA.map((d) => `<path d="${balik(d)}"/>`).join('')}</g>
      <g class="peta-halo" aria-hidden="true">${DARATAN.map((d) => `<path d="${balik(d)}"/>`).join('')}</g>
      <g class="peta-daratan">${DARATAN.map((d) => `<path d="${balik(d)}"/>`).join('')}</g>
      <g class="peta-provinsi${keadaanPeta.lapisan === 'provinsi' ? ' isi' : ''}">${lapisanProvinsi(titik)}</g>
      <g class="peta-panas" aria-hidden="true">${lapisanPanas(titik)}</g>
      <g class="peta-denyut" aria-hidden="true">${lapisanDenyut(titik, jari)}</g>
      <g class="peta-baru" aria-hidden="true">${lapisanBaru(titik, jari)}</g>
      <g class="peta-pusat" aria-hidden="true">${lapisanPusat(titik)}</g>
      <g class="peta-titik${mekar ? ' mekar' : ''}">${lapisanTitik(titik, jari, mekar)}</g>
      <g class="peta-label" aria-hidden="true" transform="scale(${skalaLabel(l)})">${lapisanLabel(titik, skalaLabel(l))}</g>
      <g class="peta-pilih" aria-hidden="true">${cincin(dipilih)}</g>
    </svg>`
}

function petaMini() {
  const [x, y, l, t] = PANDANG_AWAL()
  return `
    <div class="peta-mini" aria-hidden="true" title="Peta mini: tekan untuk berpindah">
      <svg viewBox="${x} ${y} ${l} ${t}" preserveAspectRatio="xMidYMid meet">
        <g class="peta-mini-darat">${DARATAN.map((d) => `<path d="${balik(d)}"/>`).join('')}</g>
        <rect class="peta-mini-kotak" x="${x}" y="${y}" width="${l}" height="${t}"/>
      </svg>
    </div>`
}

/* ------------------------------------------------------------- penyusun */

/**
 * Menggabungkan data induk unit dengan berita yang terpetakan kepadanya,
 * lewat `nama_upt` persis — sama dengan policy basis data.
 */
function susunTitik(unitInduk, berita) {
  const perUnit = new Map()
  for (const b of berita) {
    if (belumTerpetakan(b.nama_upt)) continue
    const kumpulan = perUnit.get(b.nama_upt) || []
    kumpulan.push(b)
    perUnit.set(b.nama_upt, kumpulan)
  }
  const sehariLalu = Date.now() - 86_400_000

  return unitInduk.map((u) => {
    const miliknya = perUnit.get(u.nama) || []
    const inti = dasar(miliknya)
    return {
      ...u,
      berita: miliknya,
      inti,
      neg: inti.filter((b) => ember(b) === 'negatif').length,
      desak: inti.filter((b) => ['Tinggi', 'Kritis'].includes(b.urgensi)).length,
      baru: inti.some((b) => (waktuBerita(b) || 0) >= sehariLalu),
      tingkat: tingkatKerawanan(miliknya),
    }
  })
}

function saringTitik(titik) {
  return titik
    .filter((u) => keadaanPeta.kanwil.startsWith('Seluruh') || u.kanwil === keadaanPeta.kanwil)
    .filter((u) => keadaanPeta.jenis.startsWith('Semua') || u.jenis === keadaanPeta.jenis)
    .filter((u) => !keadaanPeta.sembunyi.has(u.tingkat.kode))
    .filter((u) => !keadaanPeta.hanyaBermasalah
      || ['kritis', 'rawan', 'waspada'].includes(u.tingkat.kode))
}

function cocokCari(u) {
  const kata = keadaanPeta.cari.trim().toLowerCase()
  if (!kata) return true
  return [u.nama, u.kanwil, u.provinsi, u.jenis]
    .filter(Boolean).join(' ').toLowerCase().includes(kata)
}

/** Hitungan harian 30 hari terakhir untuk histogram linimasa. */
function histogram(berita) {
  const hari = Array.from({ length: HARI_LINIMASA }, () => ({ semua: 0, neg: 0 }))
  const awal = akhirHari(0) - 86_400_000
  for (const b of dasar(berita)) {
    const t = waktuBerita(b)
    if (t == null || t < awal) continue
    const i = Math.floor((t - awal) / 86_400_000)
    if (i < 0 || i >= HARI_LINIMASA) continue
    hari[i].semua += 1
    if (ember(b) === 'negatif') hari[i].neg += 1
  }
  return hari
}

/* --------------------------------------------------------------- bagian */

function legenda(titik) {
  const mode = keadaanPeta.lapisan
  let skala = ''
  if (mode === 'provinsi') {
    const agregat = perProvinsi(titik)
    const maks = maksimum([...agregat.values()], (p) => p.nilai)
    skala = `
      <div class="peta-skala-warna" title="${amankan(METRIK[keadaanPeta.metrik])} per provinsi">
        <span class="mini-teks samar-teks">0</span>
        ${[0, 1, 2, 3, 4, 5].map((i) => `<i style="background:${warnaTangga(i)}"></i>`).join('')}
        <span class="mini-teks samar-teks">${angka(maks)}</span>
      </div>`
  } else if (mode === 'panas') {
    skala = `
      <div class="peta-skala-warna panas" title="Kepadatan ${amankan(METRIK[keadaanPeta.metrik].toLowerCase())}">
        <span class="mini-teks samar-teks">Renggang</span><b class="peta-batang-panas"></b>
        <span class="mini-teks samar-teks">Padat</span>
      </div>`
  }
  return `
    <div class="peta-legenda" id="peta-legenda">
      ${KERAWANAN.map((k) => {
        const jumlah = titik.filter((u) => u.tingkat.kode === k.kode).length
        const padam = keadaanPeta.sembunyi.has(k.kode)
        return `
          <button class="peta-legenda-butir${padam ? ' padam' : ''}"
                  data-tingkat="${k.kode}" aria-pressed="${!padam}"
                  title="${amankan(k.ket)} — tekan untuk menyembunyikannya dari peta.">
            <i style="background:${warna(k.kode)}"></i>
            ${amankan(k.label)}
            <b class="angka">${angka(jumlah)}</b>
          </button>`
      }).join('')}
      <span class="peta-legenda-butir statis" title="Unit yang diberitakan dalam 24 jam terakhir">
        <i class="cincin-baru"></i>Baru 24 jam <b class="angka">${angka(titik.filter((u) => u.baru).length)}</b>
      </span>
      ${skala}
    </div>`
}

function bilahLinimasa(hist) {
  const lm = keadaanPeta.linimasa
  if (!lm.aktif) return ''
  const maks = Math.max(1, ...hist.map((h) => h.semua))
  return `
    <div class="peta-linimasa">
      <button class="tbl ikon kecil${lm.main ? ' utama' : ''}" data-aksi="putar"
              title="${lm.main ? 'Jeda' : 'Putar linimasa'}" aria-label="${lm.main ? 'Jeda' : 'Putar linimasa'}">
        ${lm.main ? IKON_JEDA : IKON_PUTAR}</button>
      <div class="peta-linimasa-jalur">
        <div class="peta-histo" aria-hidden="true">
          ${hist.map((h, i) => {
            const dalam = i <= lm.hari && i > lm.hari - JENDELA_LINIMASA
            return `<span class="${dalam ? 'dalam' : ''}" title="${tanggalPendek(akhirHari(i) - 1)}: ${h.semua} berita, ${h.neg} negatif">
              <i style="height:${((h.semua / maks) * 100).toFixed(1)}%"></i>
              <b style="height:${((h.neg / maks) * 100).toFixed(1)}%"></b></span>`
          }).join('')}
        </div>
        <input type="range" min="${JENDELA_LINIMASA - 1}" max="${HARI_LINIMASA - 1}" step="1"
               value="${lm.hari}" data-peran="linimasa" aria-label="Geser hari akhir jendela tujuh hari">
      </div>
      <div class="peta-linimasa-teks">
        <span class="label-mono">Jendela 7 hari</span>
        <b>${amankan(teksJendela())}</b>
      </div>
    </div>`
}

/** Panel samping: pencarian, unit, provinsi, atau ringkasan. */
function panelSamping(titik) {
  // Unit yang ditekan dari hasil pencarian langsung dibuka.
  const dipilih = keadaanPeta.dipilih ? titik.find((u) => u.nama === keadaanPeta.dipilih) : null
  if (dipilih) return panelUnit(dipilih)

  const kata = keadaanPeta.cari.trim()
  if (kata) return panelCari(titik, kata)
  if (keadaanPeta.provinsi) return panelProvinsi(titik, keadaanPeta.provinsi)
  return panelRingkasan(titik)
}

function panelRingkasan(titik) {
  const diberitakan = titik.filter((u) => u.inti.length)
  const neg = titik.reduce((a, u) => a + u.neg, 0)
  const gawatJumlah = titik.filter((u) => ['kritis', 'rawan'].includes(u.tingkat.kode)).length
  const provinsi = [...perProvinsi(titik).values()].filter((p) => p.nilai > 0)
    .sort((a, b) => b.nilai - a.nilai).slice(0, 6)
  const maksProv = provinsi[0]?.nilai || 1

  const gawat = titik
    .filter((u) => ['kritis', 'rawan'].includes(u.tingkat.kode))
    .sort((a, b) => {
      const urut = { kritis: 2, rawan: 1 }
      return (urut[b.tingkat.kode] - urut[a.tingkat.kode]) || (nilai(b) - nilai(a)) || (b.inti.length - a.inti.length)
    })
    .slice(0, 12)

  return `
    <div class="peta-panel">
      <div class="peta-panel-kop">
        <span class="label-mono">Ringkasan · ${amankan(teksJendela())}</span>
      </div>
      <dl class="peta-angka">
        <div><dt>Unit diberitakan</dt><dd class="angka">${angka(diberitakan.length)}</dd></div>
        <div><dt>Berita negatif</dt><dd class="angka">${angka(neg)}</dd></div>
        <div><dt>Kritis + rawan</dt><dd class="angka">${angka(gawatJumlah)}</dd></div>
      </dl>

      ${provinsi.length ? `
        <div class="peta-panel-kop" style="margin-top:14px">
          <span class="label-mono">Provinsi tersorot</span>
          <span class="mini-teks samar-teks">${amankan(METRIK[keadaanPeta.metrik])}</span>
        </div>
        <ul class="peta-prov-daftar">
          ${provinsi.map((p) => `
            <li><button data-prov-pilih="${amankan(p.nama)}">
              <span class="peta-prov-nama">${amankan(p.nama)}</span>
              <span class="peta-prov-batang"><i style="width:${((p.nilai / maksProv) * 100).toFixed(1)}%"></i></span>
              <b class="angka">${angka(p.nilai)}</b>
            </button></li>`).join('')}
        </ul>` : ''}

      <div class="peta-panel-kop" style="margin-top:14px">
        <span class="label-mono">Unit paling disorot</span>
        <span class="mini-teks samar-teks">${angka(gawat.length)} teratas</span>
      </div>
      ${gawat.length ? daftarUnit(gawat)
        : `<p class="ket" style="padding:12px 2px">Tidak ada unit berkategori rawan atau kritis
           pada saringan ini.</p>`}
    </div>`
}

function panelProvinsi(titik, nama) {
  const p = perProvinsi(titik).get(nama)
  const unit = (p?.unit || []).slice().sort((a, b) => nilai(b) - nilai(a) || b.inti.length - a.inti.length)
  return `
    <div class="peta-panel">
      <div class="peta-panel-kop">
        <span class="label-mono">Provinsi terpilih</span>
        <button class="tbl kecil samar" data-aksi="tutup-provinsi">${ikon('tutup')}Tutup</button>
      </div>
      <h3 class="peta-panel-judul">${amankan(nama)}</h3>
      <p class="mini-teks samar-teks">${angka(unit.length)} unit · ${amankan(teksJendela())}</p>
      <dl class="peta-angka">
        <div><dt>Berita</dt><dd class="angka">${angka(p?.berita || 0)}</dd></div>
        <div><dt>Negatif</dt><dd class="angka">${angka(p?.neg || 0)}</dd></div>
        <div><dt>Mendesak</dt><dd class="angka">${angka(p?.desak || 0)}</dd></div>
      </dl>
      <div class="peta-panel-kop" style="margin-top:14px">
        <span class="label-mono">Unit di provinsi ini</span>
      </div>
      ${unit.length ? daftarUnit(unit.slice(0, 40)) : '<p class="ket">Tidak ada unit pada saringan ini.</p>'}
    </div>`
}

function panelCari(titik, kata) {
  const cocok = titik.filter(cocokCari).slice(0, 30)
  return `
    <div class="peta-panel">
      <div class="peta-panel-kop">
        <span class="label-mono">Hasil pencarian</span>
        <span class="mini-teks samar-teks">${angka(cocok.length)} unit</span>
      </div>
      ${cocok.length ? daftarUnit(cocok)
        : `<p class="ket" style="padding:12px 2px">Tidak ada unit yang memuat
           &ldquo;${amankan(ringkas(kata, 40))}&rdquo; pada saringan ini.</p>`}
    </div>`
}

function daftarUnit(daftar) {
  return `
    <ul class="peta-daftar">
      ${daftar.map((u) => `
        <li>
          <button data-unit="${amankan(u.nama)}">
            <i style="background:${warna(u.tingkat.kode)}"></i>
            <span>
              <span class="peta-daftar-nama">${amankan(u.nama)}</span>
              <span class="mini-teks samar-teks">${amankan(u.kanwil || u.provinsi || '')}</span>
            </span>
            <b class="angka">${angka(u.inti.length)}</b>
          </button>
        </li>`).join('')}
    </ul>`
}

/** Grafik batang 30 hari untuk satu unit: seluruh berita dan yang negatif. */
function garisHarian(berita) {
  const hist = histogram(berita)
  const maks = Math.max(1, ...hist.map((h) => h.semua))
  const lebar = 3; const sela = 1; const tinggi = 34
  return `
    <svg class="peta-spark" viewBox="0 0 ${HARI_LINIMASA * (lebar + sela)} ${tinggi}" preserveAspectRatio="none"
         role="img" aria-label="Berita harian 30 hari terakhir">
      ${hist.map((h, i) => {
        const hs = (h.semua / maks) * tinggi
        const hn = (h.neg / maks) * tinggi
        return `<rect class="s" x="${i * (lebar + sela)}" y="${(tinggi - hs).toFixed(2)}" width="${lebar}" height="${hs.toFixed(2)}"/>
          <rect class="n" x="${i * (lebar + sela)}" y="${(tinggi - hn).toFixed(2)}" width="${lebar}" height="${hn.toFixed(2)}"/>`
      }).join('')}
    </svg>`
}

function panelUnit(u) {
  const inti = u.inti
  const terbaru = [...inti]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 6)
  const sentimen = { positif: 0, netral: 0, negatif: 0 }
  for (const b of inti) { const e = ember(b); if (e in sentimen) sentimen[e] += 1 }
  const jumlahSent = sentimen.positif + sentimen.netral + sentimen.negatif
  const kategori = new Map()
  for (const b of inti) if (b.kategori) kategori.set(b.kategori, (kategori.get(b.kategori) || 0) + 1)
  const kategoriAtas = [...kategori.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const seluruhUnit = susunTitik([u], keadaanSemua()).at(0)

  return `
    <div class="peta-panel">
      <div class="peta-panel-kop">
        <span class="label-mono">Unit terpilih</span>
        <button class="tbl kecil samar" data-aksi="tutup-unit">${ikon('tutup')}Tutup</button>
      </div>

      <h3 class="peta-panel-judul">${amankan(u.nama)}</h3>
      <p class="mini-teks samar-teks">
        ${amankan(u.jenis || '')}${u.provinsi ? ` · ${amankan(u.provinsi)}` : ''}<br>
        ${amankan(u.kanwil || '')}
      </p>

      <div class="baris gap-6" style="margin:10px 0 12px">
        ${keping(u.tingkat.label, u.tingkat.nada)}
        ${u.baru ? keping('Baru 24 jam', 'aksen') : ''}
        <span class="mini-teks samar-teks">${amankan(u.tingkat.ket)}</span>
      </div>

      <dl class="peta-angka">
        <div><dt>Berita</dt><dd class="angka">${angka(inti.length)}</dd></div>
        <div><dt>Negatif</dt><dd class="angka">${angka(u.neg)}</dd></div>
        <div><dt>Mendesak</dt><dd class="angka">${angka(u.desak)}</dd></div>
      </dl>

      ${jumlahSent ? `
        <div class="peta-sentimen" title="Sebaran sentimen (${amankan(teksJendela())})">
          <i class="pos" style="flex:${sentimen.positif}"></i>
          <i class="net" style="flex:${sentimen.netral}"></i>
          <i class="neg" style="flex:${sentimen.negatif}"></i>
        </div>
        <p class="mini-teks samar-teks" style="margin:4px 0 0">
          ${angka(sentimen.positif)} positif · ${angka(sentimen.netral)} netral · ${angka(sentimen.negatif)} negatif
        </p>` : ''}

      ${seluruhUnit?.inti.length ? `
        <div class="peta-panel-kop" style="margin-top:14px">
          <span class="label-mono">30 hari terakhir</span>
          <span class="mini-teks samar-teks"><i class="peta-kunci s"></i>berita <i class="peta-kunci n"></i>negatif</span>
        </div>
        ${garisHarian(seluruhUnit.berita)}` : ''}

      ${kategoriAtas.length ? `
        <div class="peta-panel-kop" style="margin-top:12px">
          <span class="label-mono">Kategori terbanyak</span>
        </div>
        <div class="baris gap-6" style="flex-wrap:wrap">
          ${kategoriAtas.map(([k, n]) => keping(`${k} · ${n}`, 'netral', true)).join('')}
        </div>` : ''}

      ${terbaru.length ? `
        <div class="peta-panel-kop" style="margin-top:14px">
          <span class="label-mono">Pemberitaan terakhir</span>
        </div>
        <ul class="peta-berita">
          ${terbaru.map((b) => `
            <li>
              <span class="peta-berita-judul">${amankan(ringkas(b.judul || 'Tanpa judul', 92))}</span>
              <span class="mini-teks samar-teks">
                ${keping(b.urgensi || '—', nadaUrgensi(b.urgensi), true)}
                ${amankan(b.media || '')} · ${amankan(jarakWaktu(b.created_at))}
              </span>
            </li>`).join('')}
        </ul>
        <button class="tbl kecil utama" style="margin-top:10px"
                data-halaman="${amankan(keadaanPeta.keBerita)}"
                data-saring="${amankan(JSON.stringify({ cari: u.nama }))}"
                title="Buka daftar berita unit ini">${ikon('berita')}Lihat semua berita unit ini</button>`
        : `<p class="ket" style="margin-top:12px">Belum ada berita yang terpetakan ke unit ini
           pada rentang ${amankan(teksJendela())}.</p>`}

      <div class="baris gap-6" style="margin-top:14px">
        <button class="tbl kecil" data-aksi="zum-unit">${ikon('lapangan')}Perbesar ke unit ini</button>
      </div>

      <p class="ket" style="margin-top:10px">
        Koordinat: ${u.lat.toFixed(4)}, ${u.lon.toFixed(4)}
        ${u.gedung ? '· titik gedung unit' : '· <b>masih titik pusat wilayah</b>, belum gedung unit'}
      </p>
      ${u.kembar?.length ? `
        <p class="ket" style="margin-top:6px">
          Koordinat ini sama dengan ${amankan(u.kembar.join(', '))}. Titiknya digeser sedikit
          di peta supaya masing-masing bisa dipilih; letak sebenarnya di titik pusat kecil.
          Perbaiki di Pengguna &amp; Data Induk → Koordinat UPT.
        </p>` : ''}
    </div>`
}

/** Seluruh arsip yang sedang dipegang halaman (diisi halamanPeta). */
let keadaanSemua = () => []

/* ---------------------------------------------------------- unduh PNG */

const ATRIBUT_GAYA = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-dasharray', 'opacity', 'paint-order', 'stroke-linejoin', 'font-size', 'font-weight',
  'font-family', 'text-anchor', 'dominant-baseline', 'stop-color', 'stop-opacity', 'display', 'visibility']

/**
 * Menyimpan peta yang sedang tampil sebagai PNG.
 *
 * SVG yang dijadikan gambar tidak membawa lembar gaya halaman, jadi setiap
 * warna, tebal garis, dan jari-jari yang dihitung CSS disalin dulu sebagai
 * atribut. Animasi dibuang; yang tersimpan adalah keadaan diamnya.
 */
async function unduhPng(svg, judul) {
  const klon = svg.cloneNode(true)
  // Garis bertebal tetap (non-scaling-stroke) dihitung dalam piksel layar;
  // di gambar yang lebih lebar tebalnya dikalikan supaya tetap sebanding.
  const kali = 2400 / Math.max(1, svg.getBoundingClientRect().width)
  const asli = [svg, ...svg.querySelectorAll('*')]
  const salin = [klon, ...klon.querySelectorAll('*')]
  asli.forEach((el, i) => {
    const s = getComputedStyle(el)
    const k = salin[i]
    for (const a of ATRIBUT_GAYA) {
      const v = s.getPropertyValue(a)
      if (v && v !== 'normal' && v !== 'auto') k.setAttribute(a, v)
    }
    if (s.getPropertyValue('vector-effect') === 'non-scaling-stroke') {
      k.setAttribute('vector-effect', 'non-scaling-stroke')
      const w = parseFloat(s.getPropertyValue('stroke-width'))
      if (w) k.setAttribute('stroke-width', String(w * kali))
      const da = s.getPropertyValue('stroke-dasharray')
      if (da && da !== 'none') k.setAttribute('stroke-dasharray', da.split(/[ ,]+/).map((x) => parseFloat(x) * kali).join(' '))
    }
    {
      const tr = s.getPropertyValue('translate')
      const tf = s.getPropertyValue('transform')
      const bagian = []
      if (tr && tr !== 'none') {
        const [a, b = '0'] = tr.split(/\s+/)
        bagian.push(`translate(${parseFloat(a) || 0} ${parseFloat(b) || 0})`)
      }
      if (tf && tf !== 'none' && el.tagName === 'text') bagian.push(tf)
      if (bagian.length && el.tagName !== 'g') k.setAttribute('transform', bagian.join(' '))
    }
    if (el.tagName === 'circle') {
      const r = parseFloat(s.getPropertyValue('r'))
      if (r) k.setAttribute('r', String(r))
    }
    if (s.display === 'none' || s.visibility === 'hidden') k.setAttribute('display', 'none')
    k.removeAttribute('class')
    k.removeAttribute('style')
  })
  klon.querySelectorAll('.peta-denyut, .peta-baru, .peta-dasar').forEach((g) => g.remove())

  // Ubin peta dasar tidak ikut termuat bila SVG dijadikan gambar (SVG sebagai
  // gambar tidak boleh mengambil berkas luar), jadi ubin digambar langsung ke
  // kanvas lebih dulu, lalu SVG di atasnya.
  const ubinTampil = svg.classList.contains('berdasar')
    ? [...svg.querySelectorAll('.peta-dasar image.siap')].map((el) => ({
      url: el.getAttribute('href'),
      x: Number(el.getAttribute('x')), y: Number(el.getAttribute('y')),
      w: Number(el.getAttribute('width')), h: Number(el.getAttribute('height')),
    }))
    : []

  const [x, y, l, t] = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number)
  const lebarPx = 2400
  const tinggiPx = Math.round(lebarPx * (t / l))
  const kop = 120; const kaki = 60
  klon.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  klon.setAttribute('width', String(lebarPx))
  klon.setAttribute('height', String(tinggiPx))
  const laut = getComputedStyle(svg.closest('.peta-wadah')).getPropertyValue('--peta-laut').trim() || '#DCE8F4'
  const latar = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  Object.entries({ x, y, width: l, height: t, fill: laut }).forEach(([a, v]) => latar.setAttribute(a, String(v)))
  if (!ubinTampil.length) klon.insertBefore(latar, klon.firstChild)

  const teks = new XMLSerializer().serializeToString(klon)
  const url = URL.createObjectURL(new Blob([teks], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = await new Promise((ok, gagal) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => gagal(new Error('Gambar peta tidak dapat disusun.'))
      i.src = url
    })
    const kanvas = document.createElement('canvas')
    kanvas.width = lebarPx
    kanvas.height = tinggiPx + kop + kaki
    const c = kanvas.getContext('2d')
    const gelapNya = gelap()
    c.fillStyle = gelapNya ? '#0B1220' : '#FFFFFF'
    c.fillRect(0, 0, kanvas.width, kanvas.height)
    c.fillStyle = gelapNya ? '#E8EDF7' : '#0F2C55'
    c.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif'
    c.fillText(judul, 48, 64)
    c.font = '400 26px "Plus Jakarta Sans", system-ui, sans-serif'
    c.fillStyle = gelapNya ? '#A9B4C8' : '#51607A'
    const stempel = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date())
    c.fillText(`Dicetak ${stempel} · Rentang ${teksJendela()} · Lapisan ${LAPISAN.find((x) => x.kode === keadaanPeta.lapisan)?.label}`, 48, 102)
    if (ubinTampil.length) {
      c.save()
      c.beginPath()
      c.rect(0, kop, lebarPx, tinggiPx)
      c.clip()
      c.fillStyle = laut
      c.fillRect(0, kop, lebarPx, tinggiPx)
      const hasil = await Promise.allSettled(ubinTampil.map(async (u) => {
        const r = await fetch(u.url, { mode: 'cors' })
        if (!r.ok) throw new Error(String(r.status))
        const alamat = URL.createObjectURL(await r.blob())
        try {
          const bmp = await new Promise((ok, gagal) => {
            const i = new Image()
            i.onload = () => ok(i)
            i.onerror = () => gagal(new Error('ubin'))
            i.src = alamat
          })
          return { ...u, bmp, alamat }
        } catch (e) { URL.revokeObjectURL(alamat); throw e }
      }))
      let gagal = 0
      for (const h of hasil) {
        if (h.status !== 'fulfilled') { gagal += 1; continue }
        const u = h.value
        c.drawImage(u.bmp, ((u.x - x) / l) * lebarPx, kop + ((u.y - y) / t) * tinggiPx,
          (u.w / l) * lebarPx, (u.h / t) * tinggiPx)
        URL.revokeObjectURL(u.alamat)
      }
      c.restore()
      if (gagal === hasil.length) roti('Peta dasar tidak bisa ikut disimpan; gambar memuat titik dan garis saja.', 'sedang', 6000)
    }
    c.drawImage(img, 0, kop, lebarPx, tinggiPx)
    c.font = '400 22px "Plus Jakarta Sans", system-ui, sans-serif'
    const atribusi = ubinTampil.length ? ` · ${petaDasar().atribusi}` : ''
    c.fillText(`Trans-Siber PAS · Direktorat Pengamanan dan Intelijen. Titik = letak wilayah unit, bukan alamat gedung${atribusi}`, 48, kop + tinggiPx + 40)
    const blob = await new Promise((ok) => kanvas.toBlob(ok, 'image/png'))
    if (!blob) throw new Error('Peramban menolak menyusun berkas PNG.')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `Peta Sebaran Trans-Siber PAS ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date())}.png`
    document.body.appendChild(a)
    a.click()
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 2000)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/* -------------------------------------------------------------- halaman */

/**
 * Menggambar peta ke dalam `isi` — halaman sendiri, atau wadah di Dasbor
 * Eksekutif (`tertanam: true`, yang tidak menyentuh bilah judul).
 */
export function halamanPeta({ keadaan, isi, tertanam = false }) {
  if (!keadaanPeta.pandang) keadaanPeta.pandang = PANDANG_AWAL()
  keadaanPeta.keBerita = adalahEksternal(keadaan.profil?.role) ? 'wilayah-berita' : 'berita'
  keadaanSemua = () => keadaan.berita || []

  // Sapuan mekar tidak diulang bila halaman ini baru saja digambar (misalnya
  // dasbor digambar ulang ketika arsip lengkap tiba).
  keadaanPeta.sudahMekar = Date.now() - terakhirMekar < 30_000
  keadaanPeta.linimasa.main = false
  let pengamatUkuran = null

  /** Titik yang sedang tergambar, supaya penyimak tidak perlu menyusunnya ulang. */
  let tampil = []
  let semuaTitik = []
  let animasi = null
  let pemutar = null
  let baruDiseret = false

  const svgnya = () => isi.querySelector('.peta-svg')

  /* ------------------------------------------------------- peta dasar */

  let ubin = { peta: new Map(), z: null, berhasil: 0, gagal: 0, jeda: null, sapu: null }

  function aturUlangUbin() {
    clearTimeout(ubin.jeda)
    clearTimeout(ubin.sapu)
    ubin = { peta: new Map(), z: null, berhasil: 0, gagal: 0, jeda: null, sapu: null }
  }

  function rencanaUbin() {
    if (!petaDasar().lapis.length) return
    clearTimeout(ubin.jeda)
    ubin.jeda = setTimeout(muatUbin, 90)
  }

  /** Menandai peta dasar terjangkau atau tidak; garis pantai bawaan muncul lagi bila tidak. */
  function tandaiDasar() {
    const svg = svgnya()
    const wadah = isi.querySelector('.peta-wadah')
    if (!svg || !wadah) return
    const gagalTotal = ubin.gagal >= 4 && ubin.berhasil === 0
    svg.classList.toggle('berdasar', ubin.berhasil > 0)
    wadah.classList.toggle('dasar-gagal', gagalTotal)
  }

  function muatUbin() {
    const def = petaDasar()
    const svg = svgnya()
    const g = svg?.querySelector('.peta-dasar')
    if (!g || !def.lapis.length || !isi.isConnected) return

    const [x, y, l, t] = keadaanPeta.pandang
    const ctm = svg.getScreenCTM()
    const pxPerDerajat = ctm && ctm.a ? ctm.a : svg.getBoundingClientRect().width / l
    if (!pxPerDerajat) return
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1)

    let z = Math.ceil(Math.log2((pxPerDerajat * dpr * 360) / 256))
    z = Math.max(3, Math.min(def.maks, z))
    let rentang
    for (;;) {
      const n = 2 ** z
      rentang = {
        x0: Math.max(0, ubinX(x, z)), x1: Math.min(n - 1, ubinX(x + l, z)),
        y0: Math.max(0, ubinY(-y, z)), y1: Math.min(n - 1, ubinY(-(y + t), z)),
      }
      const jumlah = (rentang.x1 - rentang.x0 + 1) * (rentang.y1 - rentang.y0 + 1)
      if (jumlah <= 90 || z <= 3) break
      z -= 1
    }

    const perlu = new Set()
    const ns = 'http://www.w3.org/2000/svg'
    let menunggu = 0
    for (let ty = rentang.y0; ty <= rentang.y1; ty++) {
      const latAtas = latUbin(ty, z)
      const latBawah = latUbin(ty + 1, z)
      for (let tx = rentang.x0; tx <= rentang.x1; tx++) {
        const lonKiri = lonUbin(tx, z)
        const lebar = 360 / 2 ** z
        def.lapis.forEach((lapis, li) => {
          const kunci = `${li}/${z}/${tx}/${ty}`
          perlu.add(kunci)
          if (ubin.peta.has(kunci)) return
          const el = document.createElementNS(ns, 'image')
          // Sedikit tumpang tindih supaya sambungan antarubin tidak berkilat.
          const tumpang = lebar * 0.004
          el.setAttribute('x', String(lonKiri - tumpang / 2))
          el.setAttribute('y', String(-latAtas - tumpang / 2))
          el.setAttribute('width', String(lebar + tumpang))
          el.setAttribute('height', String(latAtas - latBawah + tumpang))
          el.setAttribute('preserveAspectRatio', 'none')
          el.setAttribute('crossorigin', 'anonymous')
          el.dataset.z = String(z)
          el.dataset.li = String(li)
          el.classList.add('ubin')
          menunggu += 1
          el.addEventListener('load', () => {
            el.classList.add('siap')
            if (li === 0) { ubin.berhasil += 1; tandaiDasar() }
          }, { once: true })
          el.addEventListener('error', () => {
            el.remove()
            ubin.peta.delete(kunci)
            if (li === 0) { ubin.gagal += 1; tandaiDasar() }
          }, { once: true })
          el.setAttribute('href', `${ESRI}${lapis}/MapServer/tile/${z}/${ty}/${tx}`)
          g.appendChild(el)
          ubin.peta.set(kunci, el)
        })
      }
    }

    // Ubin tingkat lain tetap menjadi alas sampai ubin baru selesai dimuat,
    // supaya memperbesar tidak memperlihatkan laut kosong sesaat.
    const sapu = () => {
      for (const [kunci, el] of ubin.peta) {
        if (perlu.has(kunci)) continue
        el.remove()
        ubin.peta.delete(kunci)
      }
    }
    clearTimeout(ubin.sapu)
    if (z === ubin.z) sapu()
    else ubin.sapu = setTimeout(sapu, menunggu ? 1800 : 0)
    ubin.z = z
  }

  function hitungTitik() {
    const berita = beritaDalamJendela(keadaan.berita || [])
    semuaTitik = susunTitik(keadaanPeta.unit, berita)
    tampil = saringTitik(semuaTitik)
    return berita
  }

  function tombolSegmen(daftar, aktif, atribut) {
    return daftar.map((x) => `
      <button class="${x.kode === aktif ? 'aktif' : ''}" ${atribut}="${x.kode}"
              aria-pressed="${x.kode === aktif}" title="${amankan(x.ket || x.label)}">${amankan(x.label)}</button>`).join('')
  }

  function gambar() {
    if (keadaanPeta.galat) {
      isi.innerHTML = kartu({
        isi: pesanSistem(`<b>Data induk unit gagal dimuat.</b> ${amankan(keadaanPeta.galat)}`,
          'kritis', 'peringatan'),
      })
      return
    }

    if (!keadaanPeta.dimuat) {
      isi.innerHTML = kartu({ isi: '<div class="rangka" style="height:420px"></div>' })
      return
    }

    const berita = hitungTitik()
    const kanwilAda = [...new Set(semuaTitik.map((u) => u.kanwil).filter(Boolean))].sort()
    const takTerpetakan = berita.filter((b) => belumTerpetakan(b.nama_upt)).length
    const lm = keadaanPeta.linimasa
    const sedangMuat = keadaan.memuatSisa

    isi.innerHTML = `
      <div class="tumpuk">
        <div class="bilah-alat">
          <label class="cari" style="max-width:250px">
            ${ikon('cari')}
            <input class="masukan" type="search" data-peran="cari-peta"
                   value="${amankan(keadaanPeta.cari)}"
                   placeholder="Cari unit, provinsi, kanwil"
                   aria-label="Cari unit pada peta">
          </label>

          <select class="pilihan" data-saring="kanwil" aria-label="Saring kantor wilayah"
                  style="width:auto;min-width:200px">
            ${['Seluruh Indonesia', ...kanwilAda].map((k) =>
              `<option${k === keadaanPeta.kanwil ? ' selected' : ''}>${amankan(k)}</option>`).join('')}
          </select>

          <select class="pilihan" data-saring="jenis" aria-label="Saring jenis unit"
                  style="width:auto;min-width:120px">
            ${['Semua jenis', ...JENIS].map((j) =>
              `<option${j === keadaanPeta.jenis ? ' selected' : ''}>${amankan(j)}</option>`).join('')}
          </select>

          <button class="tbl kecil${keadaanPeta.hanyaBermasalah ? ' utama' : ''}"
                  data-aksi="hanya-bermasalah" aria-pressed="${keadaanPeta.hanyaBermasalah}">
            ${ikon('saring')}Hanya yang bermasalah
          </button>

          <div class="dorong baris gap-6">
            <span class="mini-teks samar-teks" id="peta-hitung">
              ${angka(tampil.length)} dari ${angka(semuaTitik.length)} unit
            </span>
          </div>
        </div>

        <div class="bilah-alat peta-alat-2">
          <div class="peta-segmen" role="group" aria-label="Lapisan peta">
            ${tombolSegmen(LAPISAN, keadaanPeta.lapisan, 'data-lapisan')}
          </div>

          <select class="pilihan" data-saring="dasar" aria-label="Peta dasar"
                  style="width:auto;min-width:160px" title="Peta dasar: satelit, jalan, topografi">
            ${PETA_DASAR.map((d) =>
              `<option value="${d.kode}"${d.kode === keadaanPeta.dasar ? ' selected' : ''}>Peta dasar: ${amankan(d.label)}</option>`).join('')}
          </select>

          <select class="pilihan" data-saring="metrik" aria-label="Ukuran yang dipetakan"
                  style="width:auto;min-width:210px">
            ${Object.entries(METRIK).map(([k, v]) =>
              `<option value="${k}"${k === keadaanPeta.metrik ? ' selected' : ''}>${amankan(v)}</option>`).join('')}
          </select>

          <div class="peta-segmen kecil${lm.aktif ? ' padam' : ''}" role="group" aria-label="Rentang waktu">
            ${tombolSegmen(RENTANG, keadaanPeta.rentang, 'data-rentang')}
          </div>

          <button class="tbl kecil${lm.aktif ? ' utama' : ''}" data-aksi="linimasa" aria-pressed="${lm.aktif}"
                  title="Putar perkembangan 30 hari terakhir">${ikon('jam')}Linimasa</button>

          <div class="dorong baris gap-6">
            <button class="tbl kecil${keadaanPeta.batasProvinsi ? ' aktif-halus' : ' samar'}" data-aksi="batas-provinsi"
                    aria-pressed="${keadaanPeta.batasProvinsi}" title="Tampilkan batas provinsi">Batas</button>
            <button class="tbl kecil${keadaanPeta.label ? ' aktif-halus' : ' samar'}" data-aksi="label"
                    aria-pressed="${keadaanPeta.label}" title="Nama unit saat peta diperbesar">Label</button>
            <button class="tbl kecil" data-aksi="unduh-png" title="Simpan peta sebagai gambar PNG">${ikon('unduh')}PNG</button>
          </div>
        </div>

        <div class="peta-tata">
          ${kartu({
            rapat: true,
            isi: `
              <div class="peta-wadah${keadaanPeta.penuh ? ' penuh' : ''}${petaDasar().lapis.length ? ' ada-dasar' : ''}" id="peta-wadah" tabindex="0"
                   aria-label="Peta yang dapat digeser dan diperbesar. Tombol panah menggeser, tambah dan kurang memperbesar, angka nol mengembalikan pandangan ke seluruh Indonesia.">
                ${svgPeta(tampil)}

                <div class="peta-kendali">
                  <button class="tbl ikon kecil" data-aksi="perbesar"
                          title="Perbesar" aria-label="Perbesar">${ikon('tambah')}</button>
                  <button class="tbl ikon kecil" data-aksi="perkecil"
                          title="Perkecil" aria-label="Perkecil">${ikon('kurang')}</button>
                  <button class="tbl ikon kecil" data-aksi="pandang-awal"
                          title="Kembali ke seluruh Indonesia"
                          aria-label="Kembali ke seluruh Indonesia">${ikon('peta')}</button>
                  <button class="tbl ikon kecil" data-aksi="layar-penuh"
                          title="${keadaanPeta.penuh ? 'Keluar dari layar penuh' : 'Layar penuh'}"
                          aria-label="Layar penuh">${keadaanPeta.penuh ? IKON_KECIL : IKON_PENUH}</button>
                </div>

                ${petaMini()}

                <div class="peta-hud" aria-hidden="true">
                  <div class="peta-skala">
                    <span class="peta-skala-batang"></span>
                    <b class="peta-skala-teks">&mdash;</b>
                  </div>
                  <div class="peta-zum"><b>1,0&times;</b></div>
                  <div class="peta-koord"></div>
                </div>

                ${lm.aktif ? `<div class="peta-cap-waktu" aria-live="polite">${amankan(teksJendela())}</div>` : ''}
                ${sedangMuat ? '<div class="peta-muat-sisa">Menyusun arsip lengkap&hellip;</div>' : ''}

                <div class="peta-tip" hidden></div>

                ${petaDasar().lapis.length ? `
                  <div class="peta-atribusi">${amankan(petaDasar().atribusi)}</div>
                  <div class="peta-dasar-gagal" role="status">Peta dasar tidak terjangkau dari jaringan ini. Ditampilkan garis pantai bawaan.</div>` : ''}

                <p class="peta-petunjuk" aria-hidden="true">
                  Tahan <kbd>Ctrl</kbd> sambil memutar roda untuk memperbesar peta
                </p>
              </div>
              <div id="peta-linimasa">${bilahLinimasa(histogram(keadaan.berita || []))}</div>
              ${legenda(tampil)}
              <p class="ket peta-catatan">
                ${ikon('info')}
                <span>
                  ${amankan(LAPISAN.find((x) => x.kode === keadaanPeta.lapisan)?.ket || '')}
                  ${(() => {
                    const gedung = keadaanPeta.unit.filter((u) => u.gedung).length
                    return gedung
                      ? `${angka(gedung)} dari ${angka(keadaanPeta.unit.length)} unit sudah bertitik di gedungnya;
                         sisanya masih titik pusat kota atau kabupaten dan disebut di panel unitnya.`
                      : `Titik menunjukkan letak wilayah unit, <b>bukan alamat gedungnya</b>: koordinat
                         sebagian besar unit masih berupa titik pusat kota atau kabupaten.`
                  })()}
                  ${takTerpetakan ? `<br>${angka(takTerpetakan)} berita pada rentang ini belum terpetakan ke unit mana pun.` : ''}
                </span>
              </p>`,
          })}
          <div id="peta-samping">${panelSamping(tampil)}</div>
        </div>
      </div>`

    if (!keadaanPeta.sudahMekar) terakhirMekar = Date.now()
    keadaanPeta.sudahMekar = true
    pasangPeta()
    terapkanCari()
    perbaruiHud()
    perbaruiMini()
    perbaruiCincin()
    aturUlangUbin()
    // Ukuran layar baru pasti sesudah tata letak selesai.
    requestAnimationFrame(() => muatUbin())
  }

  /**
   * Memperbarui lapisan data di tempat, tanpa membangun ulang SVG.
   * Dipakai linimasa (beberapa kali sedetik) dan kedatangan arsip lengkap.
   */
  function perbaruiLapisan() {
    const svg = svgnya()
    if (!svg) { gambar(); return }
    hitungTitik()
    const jari = jariUntuk(keadaanPeta.pandang[2])
    svg.querySelector('.peta-provinsi').innerHTML = lapisanProvinsi(tampil)
    svg.querySelector('.peta-panas').innerHTML = lapisanPanas(tampil)
    svg.querySelector('.peta-denyut').innerHTML = lapisanDenyut(tampil, jari)
    svg.querySelector('.peta-baru').innerHTML = lapisanBaru(tampil, jari)
    const g = svg.querySelector('.peta-titik')
    g.classList.remove('mekar')
    g.innerHTML = lapisanTitik(tampil, jari, false)
    svg.querySelector('.peta-label').innerHTML = lapisanLabel(tampil)
    svg.querySelector('.peta-pusat').innerHTML = lapisanPusat(tampil)
    perbaruiCincin()
    terapkanCari()
    const leg = isi.querySelector('#peta-legenda')
    if (leg) leg.outerHTML = legenda(tampil)
    const hit = isi.querySelector('#peta-hitung')
    if (hit) hit.textContent = `${angka(tampil.length)} dari ${angka(semuaTitik.length)} unit`
    const cap = isi.querySelector('.peta-cap-waktu')
    if (cap) cap.textContent = teksJendela()
    const lmWadah = isi.querySelector('#peta-linimasa')
    if (lmWadah) {
      const geser = lmWadah.querySelector('input[type=range]')
      const fokus = document.activeElement === geser
      lmWadah.innerHTML = bilahLinimasa(histogram(keadaan.berita || []))
      if (fokus) lmWadah.querySelector('input[type=range]')?.focus()
    }
    const muat = isi.querySelector('.peta-muat-sisa')
    if (muat && !keadaan.memuatSisa) muat.remove()
    gambarPanel(false)
  }

  function gambarPanel(gerak = true) {
    const wadah = isi.querySelector('#peta-samping')
    if (!wadah) return
    wadah.innerHTML = panelSamping(tampil)
    const panel = wadah.firstElementChild
    if (gerak && panel && !kurangiGerak()) {
      panel.classList.add('masuk')
      panel.addEventListener('animationend', () => panel.classList.remove('masuk'), { once: true })
    }
  }

  /* ----------------------------------------------------------- pandang */

  function terapkanPandang(pandang) {
    keadaanPeta.pandang = pandang
    const svg = svgnya()
    if (!svg) return
    svg.setAttribute('viewBox', pandang.map((n) => n.toFixed(4)).join(' '))
    svg.style.setProperty('--jari', jariUntuk(pandang[2]).toFixed(4))
    svg.style.setProperty('--teks', (pandang[2] * 0.017).toPrecision(4))
    const k = skalaLabel(pandang[2])
    const gl = svg.querySelector('.peta-label')
    if (gl && gl.dataset.k !== String(k)) {
      gl.dataset.k = String(k)
      svg.style.setProperty('--ks', String(k))
      gl.setAttribute('transform', `scale(${k})`)
      for (const t of gl.querySelectorAll('text')) {
        t.setAttribute('x', (Number(t.dataset.lon) / k).toFixed(3))
        t.setAttribute('y', (-Number(t.dataset.lat) / k).toFixed(3))
      }
    }
    svg.style.setProperty('--pf', faktorPanas(pandang[2]).toFixed(3))
    svg.classList.toggle('dekat', pandang[2] < LEBAR_LABEL)
    svg.classList.toggle('dekat-sekali', pandang[2] < 1.6)
    perbaruiHud()
    perbaruiMini()
    rencanaUbin()
  }

  /** Menyalin jari-jari ke atribut r untuk peramban tanpa properti CSS r. */
  function setelJariAtribut() {
    const svg = svgnya()
    if (!svg) return
    const jari = jariUntuk(keadaanPeta.pandang[2])
    for (const c of svg.querySelectorAll('.peta-titik circle')) {
      c.setAttribute('r', (jari * Number(c.dataset.skala || 1)).toFixed(4))
    }
    for (const c of svg.querySelectorAll('.peta-denyut circle, .peta-baru circle')) {
      c.setAttribute('r', jari.toFixed(4))
    }
  }

  function pindahPandang(tujuan, durasi = DURASI_PINDAH) {
    if (animasi) cancelAnimationFrame(animasi)
    animasi = null

    if (kurangiGerak() || !svgnya()) {
      terapkanPandang(tujuan)
      setelJariAtribut()
      return
    }

    const awal = [...keadaanPeta.pandang]
    const tengahAwal = [awal[0] + awal[2] / 2, awal[1] + awal[3] / 2]
    const tengahTujuan = [tujuan[0] + tujuan[2] / 2, tujuan[1] + tujuan[3] / 2]
    const mulai = performance.now()

    const langkah = (waktu) => {
      const p = Math.min(1, (waktu - mulai) / durasi)
      const e = p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2
      const lebar = awal[2] * ((tujuan[2] / awal[2]) ** e)
      const tinggi = lebar * ASPEK()
      const cx = tengahAwal[0] + (tengahTujuan[0] - tengahAwal[0]) * e
      const cy = tengahAwal[1] + (tengahTujuan[1] - tengahAwal[1]) * e
      terapkanPandang([cx - lebar / 2, cy - tinggi / 2, lebar, tinggi])

      if (p < 1) { animasi = requestAnimationFrame(langkah); return }
      animasi = null
      terapkanPandang(tujuan)
      setelJariAtribut()
    }
    animasi = requestAnimationFrame(langkah)
  }

  function zumDi(faktor, jangkar) {
    const [x, y, l, t] = keadaanPeta.pandang
    const lebar = Math.min(PANDANG_AWAL()[2], Math.max(zumMaks(), l * faktor))
    const tinggi = lebar * ASPEK()
    const titik = jangkar || [x + l / 2, y + t / 2]
    return dalamBatas([
      titik[0] - (titik[0] - x) * (lebar / l),
      titik[1] - (titik[1] - y) * (tinggi / t),
      lebar,
    ])
  }

  function pastikanTerlihat(u) {
    const [x, y, l, t] = keadaanPeta.pandang
    const px = u.lon
    const py = -u.lat
    const tepi = 0.1
    const di = px > x + l * tepi && px < x + l * (1 - tepi)
      && py > y + t * tepi && py < y + t * (1 - tepi)
    if (di) return
    pindahPandang(dalamBatas([px - l / 2, py - t / 2, l]), 420)
  }

  function pandangProvinsi(nama) {
    const p = bentuk().find((x) => x.nama === nama)
    if (!p) return null
    const k = p.kotak
    return pandangMemuat([{ lon: k.minLon, lat: k.minLat }, { lon: k.maxLon, lat: k.maxLat }], 0.5)
  }

  /* --------------------------------------------------------------- hud */

  function perbaruiHud() {
    const svg = svgnya()
    const wadah = isi.querySelector('.peta-hud')
    if (!svg || !wadah) return

    const [, y, l, t] = keadaanPeta.pandang
    const ctm = svg.getScreenCTM()
    const pxPerDerajat = ctm && ctm.a ? ctm.a : svg.getBoundingClientRect().width / l
    if (!pxPerDerajat) return

    const latTengah = -(y + t / 2)
    const kmPerPx = (111.32 * Math.cos((latTengah * Math.PI) / 180)) / pxPerDerajat
    const incar = kmPerPx * 130
    const km = PANJANG_SKALA.reduce((a, b) => (Math.abs(b - incar) < Math.abs(a - incar) ? b : a))

    wadah.querySelector('.peta-skala-batang').style.width = `${(km / kmPerPx).toFixed(1)}px`
    wadah.querySelector('.peta-skala-teks').textContent = km < 1 ? `${angka(km * 1000)} m` : `${angka(km)} km`
    wadah.querySelector('.peta-zum b').textContent =
      `${(BENTANG / l).toFixed(1).replace('.', ',')}×`
  }

  function perbaruiMini() {
    const mini = isi.querySelector('.peta-mini')
    const kotak = mini?.querySelector('.peta-mini-kotak')
    if (!kotak) return
    const [x, y, l, t] = keadaanPeta.pandang
    kotak.setAttribute('x', x.toFixed(3))
    kotak.setAttribute('y', y.toFixed(3))
    kotak.setAttribute('width', l.toFixed(3))
    kotak.setAttribute('height', t.toFixed(3))
    mini.classList.toggle('tampak', l < PANDANG_AWAL()[2] * 0.82)
  }

  /* ------------------------------------------------------------- sorot */

  function titikNode(nama) {
    const svg = svgnya()
    if (!svg || !nama) return null
    return svg.querySelector(`.peta-titik circle[data-unit="${CSS.escape(nama)}"]`)
  }

  function perbaruiCincin() {
    const svg = svgnya()
    if (!svg) return
    const u = tampil.find((x) => x.nama === keadaanPeta.dipilih)
    svg.querySelector('.peta-pilih').innerHTML = cincin(u)
    for (const c of svg.querySelectorAll('.peta-titik circle.terpilih')) c.classList.remove('terpilih')
    titikNode(keadaanPeta.dipilih)?.classList.add('terpilih')
    for (const p of svg.querySelectorAll('.peta-provinsi path.terpilih')) p.classList.remove('terpilih')
    if (keadaanPeta.provinsi) {
      svg.querySelector(`.peta-provinsi path[data-prov="${CSS.escape(keadaanPeta.provinsi)}"]`)?.classList.add('terpilih')
    }
  }

  function terapkanCari() {
    const svg = svgnya()
    if (!svg) return
    const mencari = keadaanPeta.cari.trim().length > 0
    svg.classList.toggle('mencari', mencari)
    if (!mencari) {
      for (const c of svg.querySelectorAll('.peta-titik circle.redup')) c.classList.remove('redup')
      return
    }
    const cocok = new Set(tampil.filter(cocokCari).map((u) => u.nama))
    for (const c of svg.querySelectorAll('.peta-titik circle')) {
      c.classList.toggle('redup', !cocok.has(c.dataset.unit))
    }
  }

  function pilih(nama, { dekati = true } = {}) {
    keadaanPeta.dipilih = nama
    perbaruiCincin()
    gambarPanel()
    const u = tampil.find((x) => x.nama === nama)
    if (u && dekati) pastikanTerlihat(u)
  }

  function pilihProvinsi(nama) {
    keadaanPeta.provinsi = nama
    keadaanPeta.dipilih = null
    perbaruiCincin()
    gambarPanel()
    const tujuan = pandangProvinsi(nama)
    if (tujuan) pindahPandang(tujuan)
  }

  /* -------------------------------------------------------------- tip */

  function letakkanTip(tip, ev) {
    const wadah = isi.querySelector('.peta-wadah')
    if (!wadah) return
    const kotak = wadah.getBoundingClientRect()
    const lebar = tip.offsetWidth
    const tinggi = tip.offsetHeight
    const kiri = Math.min(Math.max(ev.clientX - kotak.left + 14, 6), Math.max(6, kotak.width - lebar - 6))
    const atas = Math.min(Math.max(ev.clientY - kotak.top - tinggi - 12, 6), Math.max(6, kotak.height - tinggi - 6))
    tip.style.transform = `translate(${kiri.toFixed(0)}px, ${atas.toFixed(0)}px)`
  }

  function tampilkanTip(node, ev) {
    const tip = isi.querySelector('.peta-tip')
    if (!tip) return
    const u = tampil.find((x) => x.nama === node.dataset.unit)
    if (!u) return
    tip.innerHTML = `
      <b>${amankan(u.nama)}</b>
      <span><i style="background:${warna(u.tingkat.kode)}"></i>${amankan(u.tingkat.label)}
        &middot; ${angka(u.inti.length)} berita &middot; ${angka(u.neg)} negatif</span>
      <span class="samar-teks">${amankan(u.kanwil || u.provinsi || '')}${u.baru ? ' · baru 24 jam' : ''}</span>
      ${u.kembar?.length ? `<span class="samar-teks">Satu titik dengan ${amankan(u.kembar.join(', '))}</span>` : ''}`
    tip.hidden = false
    letakkanTip(tip, ev)
  }

  function tampilkanTipProvinsi(nama, ev) {
    const tip = isi.querySelector('.peta-tip')
    if (!tip) return
    const p = perProvinsi(tampil).get(nama)
    tip.innerHTML = `
      <b>${amankan(nama)}</b>
      <span>${angka(p?.unit.length || 0)} unit &middot; ${angka(p?.berita || 0)} berita &middot; ${angka(p?.neg || 0)} negatif</span>
      <span class="samar-teks">${amankan(METRIK[keadaanPeta.metrik])}: ${angka(p?.nilai || 0)}</span>`
    tip.hidden = false
    letakkanTip(tip, ev)
  }

  function sembunyikanTip() {
    const tip = isi.querySelector('.peta-tip')
    if (tip) tip.hidden = true
  }

  /* ---------------------------------------------------------- linimasa */

  function hentikanPutar() {
    if (pemutar) clearInterval(pemutar)
    pemutar = null
    keadaanPeta.linimasa.main = false
  }

  function mulaiPutar() {
    const lm = keadaanPeta.linimasa
    if (lm.hari >= HARI_LINIMASA - 1) {
      // Mulai dari jendela pertama yang berisi berita, bukan dari hari-hari kosong.
      const hist = histogram(keadaan.berita || [])
      const pertama = hist.findIndex((h) => h.semua > 0)
      lm.hari = Math.min(HARI_LINIMASA - 2, Math.max(JENDELA_LINIMASA - 1, pertama))
    }
    lm.main = true
    perbaruiLapisan()
    pemutar = setInterval(() => {
      if (!isi.isConnected) { hentikanPutar(); return }
      if (lm.hari >= HARI_LINIMASA - 1) { hentikanPutar(); perbaruiLapisan(); return }
      lm.hari += 1
      perbaruiLapisan()
    }, kurangiGerak() ? 1400 : 750)
  }

  /* ------------------------------------------------------ geser & zum */

  function pasangPeta() {
    const svg = svgnya()
    const wadah = isi.querySelector('.peta-wadah')
    if (!svg || !wadah) return

    const keDerajat = (clientX, clientY, el = svg) => {
      const ctm = el.getScreenCTM()
      if (!ctm) return null
      const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
      return [p.x, p.y]
    }

    const jari = new Map()
    let seret = null
    let cubit = null

    svg.addEventListener('pointerdown', (ev) => {
      jari.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      baruDiseret = false

      if (jari.size === 2) {
        seret = null
        const [a, b] = [...jari.values()]
        cubit = {
          jarak: Math.hypot(a.x - b.x, a.y - b.y),
          pandang: [...keadaanPeta.pandang],
          jangkar: keDerajat((a.x + b.x) / 2, (a.y + b.y) / 2),
        }
        return
      }

      if (jari.size > 2) return
      if (ev.target.closest('[data-unit]')) return
      const ctm = svg.getScreenCTM()
      if (!ctm || !ctm.a) return
      seret = { x: ev.clientX, y: ev.clientY, pandang: [...keadaanPeta.pandang], perPx: 1 / ctm.a }
      svg.setPointerCapture(ev.pointerId)
      svg.classList.add('menyeret')
    })

    svg.addEventListener('pointermove', (ev) => {
      if (jari.has(ev.pointerId)) jari.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })

      if (cubit && jari.size === 2) {
        baruDiseret = true
        const [a, b] = [...jari.values()]
        const jarak = Math.hypot(a.x - b.x, a.y - b.y)
        if (!jarak || !cubit.jarak) return
        const l = cubit.pandang[2]
        const lebar = Math.min(PANDANG_AWAL()[2], Math.max(zumMaks(), l * (cubit.jarak / jarak)))
        const j = cubit.jangkar || [cubit.pandang[0] + l / 2, cubit.pandang[1] + cubit.pandang[3] / 2]
        terapkanPandang(dalamBatas([
          j[0] - (j[0] - cubit.pandang[0]) * (lebar / l),
          j[1] - (j[1] - cubit.pandang[1]) * (lebar / l),
          lebar,
        ]))
        return
      }

      if (!seret) return
      if (Math.hypot(ev.clientX - seret.x, ev.clientY - seret.y) > 5) baruDiseret = true
      terapkanPandang(dalamBatas([
        seret.pandang[0] - (ev.clientX - seret.x) * seret.perPx,
        seret.pandang[1] - (ev.clientY - seret.y) * seret.perPx,
        seret.pandang[2],
      ]))
    })

    const lepas = (ev) => {
      jari.delete(ev.pointerId)
      if (jari.size < 2 && cubit) { cubit = null; setelJariAtribut() }
      if (!seret) return
      seret = null
      svg.classList.remove('menyeret')
      setelJariAtribut()
      try { svg.releasePointerCapture(ev.pointerId) } catch { /* penunjuk sudah dilepas */ }
    }
    svg.addEventListener('pointerup', lepas)
    svg.addEventListener('pointercancel', lepas)

    let jedaRoda = null
    let jedaPetunjuk = null

    // Roda tanpa Ctrl menggulir halaman; dengan Ctrl (atau di layar penuh) memperbesar.
    svg.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey && !ev.metaKey && !keadaanPeta.penuh) {
        const petunjuk = wadah.querySelector('.peta-petunjuk')
        if (petunjuk) {
          petunjuk.classList.add('tampak')
          clearTimeout(jedaPetunjuk)
          jedaPetunjuk = setTimeout(() => petunjuk.classList.remove('tampak'), 1600)
        }
        return
      }
      ev.preventDefault()
      if (animasi) { cancelAnimationFrame(animasi); animasi = null }
      terapkanPandang(zumDi(ev.deltaY > 0 ? 1.18 : 1 / 1.18, keDerajat(ev.clientX, ev.clientY)))
      clearTimeout(jedaRoda)
      jedaRoda = setTimeout(setelJariAtribut, 160)
    }, { passive: false })

    svg.addEventListener('dblclick', (ev) => {
      pindahPandang(zumDi(ev.shiftKey ? 1 / 0.45 : 0.45, keDerajat(ev.clientX, ev.clientY)), 420)
    })

    const koord = wadah.querySelector('.peta-koord')
    svg.addEventListener('pointermove', (ev) => {
      const d = keDerajat(ev.clientX, ev.clientY)
      if (koord && d) {
        const lat = -d[1]
        koord.textContent = `${Math.abs(lat).toFixed(2).replace('.', ',')}° ${lat < 0 ? 'LS' : 'LU'} · ${d[0].toFixed(2).replace('.', ',')}° BT`
      }
      if (seret || cubit) { sembunyikanTip(); return }
      const node = ev.target.closest('[data-unit]')
      if (node) { tampilkanTip(node, ev); return }
      const prov = ev.target.closest('[data-prov]')
      if (prov && keadaanPeta.lapisan === 'provinsi') { tampilkanTipProvinsi(prov.dataset.prov, ev); return }
      sembunyikanTip()
    })
    svg.addEventListener('pointerleave', () => {
      sembunyikanTip()
      if (koord) koord.textContent = ''
    })

    // Peta mini: tekan untuk memindahkan pusat pandangan ke sana.
    const mini = wadah.querySelector('.peta-mini svg')
    mini?.addEventListener('click', (ev) => {
      const d = keDerajat(ev.clientX, ev.clientY, mini)
      if (d) pindahPandang(pandangDiTitik(d[0], d[1], keadaanPeta.pandang[2]), 420)
    })

    wadah.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && keadaanPeta.penuh) { ev.preventDefault(); aturPenuh(false); return }
      if (ev.target !== wadah) return
      const [x, y, l, t] = keadaanPeta.pandang
      const arah = {
        ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      }[ev.key]
      if (arah) {
        ev.preventDefault()
        pindahPandang(dalamBatas([x + arah[0] * l * 0.16, y + arah[1] * t * 0.16, l]), 260)
        return
      }
      if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); pindahPandang(zumDi(0.6), 320) }
      else if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); pindahPandang(zumDi(1 / 0.6), 320) }
      else if (ev.key === '0') { ev.preventDefault(); pindahPandang(PANDANG_AWAL()) }
    })

    if (globalThis.ResizeObserver) {
      pengamatUkuran?.disconnect()
      pengamatUkuran = new ResizeObserver(() => { perbaruiHud(); rencanaUbin() })
      pengamatUkuran.observe(wadah)
    }
  }

  /** Layar penuh lewat kelas (berjalan juga di Safari iPad), plus API bila ada. */
  function aturPenuh(nyala) {
    keadaanPeta.penuh = nyala
    const wadah = isi.querySelector('.peta-wadah')
    if (!wadah) return
    wadah.classList.toggle('penuh', nyala)
    document.documentElement.classList.toggle('peta-layar-penuh', nyala)
    const tbl = wadah.querySelector('[data-aksi="layar-penuh"]')
    if (tbl) {
      tbl.innerHTML = nyala ? IKON_KECIL : IKON_PENUH
      tbl.title = nyala ? 'Keluar dari layar penuh' : 'Layar penuh'
    }
    try {
      if (nyala && wadah.requestFullscreen && !document.fullscreenElement) wadah.requestFullscreen().catch(() => {})
      if (!nyala && document.fullscreenElement) document.exitFullscreen().catch(() => {})
    } catch { /* kelas saja sudah cukup */ }
    wadah.focus({ preventScroll: true })
    requestAnimationFrame(() => { perbaruiHud(); perbaruiMini() })
  }

  document.addEventListener('fullscreenchange', function keluarPenuh() {
    if (!isi.isConnected) { document.removeEventListener('fullscreenchange', keluarPenuh); return }
    if (!document.fullscreenElement && keadaanPeta.penuh) aturPenuh(false)
  })

  /* ---------------------------------------------------------- penyimak */

  isi.addEventListener('change', (ev) => {
    const bidang = ev.target.dataset.saring
    if (!bidang || !(bidang in keadaanPeta)) return
    keadaanPeta[bidang] = ev.target.value
    if (bidang === 'dasar') {
      try { localStorage.setItem('peta-dasar', ev.target.value) } catch { /* abaikan */ }
      // Tanpa peta dasar, pandang yang terlalu dekat dikembalikan ke batas lama.
      keadaanPeta.pandang = dalamBatas(keadaanPeta.pandang)
      gambar()
      return
    }
    if (bidang !== 'metrik') { keadaanPeta.dipilih = null; keadaanPeta.provinsi = null }

    const tujuan = bidang === 'kanwil'
      ? (ev.target.value.startsWith('Seluruh') ? PANDANG_AWAL()
        : pandangMemuat(keadaanPeta.unit.filter((u) => u.kanwil === ev.target.value)))
      : null

    gambar()
    if (tujuan) pindahPandang(tujuan)
  })

  let jedaCari = null
  isi.addEventListener('input', (ev) => {
    if (ev.target.dataset.peran === 'linimasa') {
      hentikanPutar()
      keadaanPeta.linimasa.hari = Number(ev.target.value)
      perbaruiLapisan()
      return
    }
    if (ev.target.dataset.peran !== 'cari-peta') return
    const nilaiCari = ev.target.value
    clearTimeout(jedaCari)
    jedaCari = setTimeout(() => {
      keadaanPeta.cari = nilaiCari
      keadaanPeta.dipilih = null
      terapkanCari()
      perbaruiCincin()
      gambarPanel()
      const cocok = tampil.filter(cocokCari)
      if (nilaiCari.trim() && cocok.length && cocok.length <= 12) pindahPandang(pandangMemuat(cocok, 1.6))
      else if (!nilaiCari.trim()) pindahPandang(PANDANG_AWAL())
    }, 200)
  })

  isi.addEventListener('click', async (ev) => {
    if (baruDiseret && ev.target.closest('.peta-svg')) { baruDiseret = false; return }

    const titikUnit = ev.target.closest('[data-unit]')
    if (titikUnit) { pilih(titikUnit.dataset.unit); return }

    const provPilih = ev.target.closest('[data-prov-pilih]')?.dataset.provPilih
    if (provPilih) { pilihProvinsi(provPilih); return }

    const prov = ev.target.closest('.peta-svg [data-prov]')?.dataset.prov
    if (prov && keadaanPeta.lapisan === 'provinsi') { pilihProvinsi(prov); return }

    const lapisan = ev.target.closest('[data-lapisan]')?.dataset.lapisan
    if (lapisan) { keadaanPeta.lapisan = lapisan; gambar(); return }

    const rentang = ev.target.closest('[data-rentang]')?.dataset.rentang
    if (rentang) {
      keadaanPeta.rentang = rentang
      if (keadaanPeta.linimasa.aktif) { hentikanPutar(); keadaanPeta.linimasa.aktif = false }
      gambar()
      return
    }

    const tingkat = ev.target.closest('[data-tingkat]')?.dataset.tingkat
    if (tingkat) {
      if (keadaanPeta.sembunyi.has(tingkat)) keadaanPeta.sembunyi.delete(tingkat)
      else keadaanPeta.sembunyi.add(tingkat)
      perbaruiLapisan()
      return
    }

    const aksi = ev.target.closest('[data-aksi]')?.dataset.aksi
    if (aksi === 'perbesar') pindahPandang(zumDi(0.6), 380)
    else if (aksi === 'perkecil') pindahPandang(zumDi(1 / 0.6), 380)
    else if (aksi === 'pandang-awal') {
      keadaanPeta.kanwil = 'Seluruh Indonesia'
      keadaanPeta.provinsi = null
      gambar()
      pindahPandang(PANDANG_AWAL())
    } else if (aksi === 'tutup-unit') {
      keadaanPeta.dipilih = null
      perbaruiCincin()
      gambarPanel()
    } else if (aksi === 'tutup-provinsi') {
      keadaanPeta.provinsi = null
      perbaruiCincin()
      gambarPanel()
      pindahPandang(PANDANG_AWAL())
    } else if (aksi === 'zum-unit') {
      const u = tampil.find((x) => x.nama === keadaanPeta.dipilih)
      if (u) pindahPandang(pandangDiTitik(u.lon, -u.lat, petaDasar().lapis.length ? 0.12 : 2.6))
    } else if (aksi === 'hanya-bermasalah') {
      keadaanPeta.hanyaBermasalah = !keadaanPeta.hanyaBermasalah
      gambar()
    } else if (aksi === 'batas-provinsi') {
      keadaanPeta.batasProvinsi = !keadaanPeta.batasProvinsi
      gambar()
    } else if (aksi === 'label') {
      keadaanPeta.label = !keadaanPeta.label
      gambar()
    } else if (aksi === 'linimasa') {
      const lm = keadaanPeta.linimasa
      lm.aktif = !lm.aktif
      hentikanPutar()
      if (lm.aktif) lm.hari = HARI_LINIMASA - 1
      gambar()
    } else if (aksi === 'putar') {
      if (keadaanPeta.linimasa.main) { hentikanPutar(); perbaruiLapisan() } else mulaiPutar()
    } else if (aksi === 'layar-penuh') {
      aturPenuh(!keadaanPeta.penuh)
    } else if (aksi === 'unduh-png') {
      const svg = svgnya()
      if (!svg) return
      const tbl = ev.target.closest('button')
      tbl.disabled = true
      try {
        await unduhPng(svg, keadaanPeta.kanwil.startsWith('Seluruh')
          ? 'Peta Sebaran Pemberitaan UPT Pemasyarakatan'
          : `Peta Sebaran Pemberitaan · ${keadaanPeta.kanwil}`)
        roti('Peta tersimpan sebagai gambar PNG.', 'positif', 4000)
      } catch (galat) {
        roti(galat?.message || 'Peta gagal disimpan.', 'kritis', 6000)
      } finally {
        tbl.disabled = false
      }
    }
  })

  isi.addEventListener('pointerover', (ev) => {
    const barisDaftar = ev.target.closest('.peta-daftar button[data-unit]')
    if (!barisDaftar) return
    const svg = svgnya()
    if (!svg) return
    for (const c of svg.querySelectorAll('.peta-titik circle.tunjuk')) c.classList.remove('tunjuk')
    titikNode(barisDaftar.dataset.unit)?.classList.add('tunjuk')
  })

  isi.addEventListener('pointerout', (ev) => {
    if (!ev.target.closest('.peta-daftar button[data-unit]')) return
    for (const c of svgnya()?.querySelectorAll('.peta-titik circle.tunjuk') || []) {
      c.classList.remove('tunjuk')
    }
  })

  isi.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && keadaanPeta.dipilih) {
      keadaanPeta.dipilih = null
      perbaruiCincin()
      gambarPanel()
      return
    }
    if (ev.key !== 'Enter' && ev.key !== ' ') return
    const titikUnit = ev.target.closest('.peta-svg [data-unit]')
    if (!titikUnit) return
    ev.preventDefault()
    pilih(titikUnit.dataset.unit)
  })

  // Arsip lengkap yang menyusul di belakang layar: lapisan diperbarui di tempat.
  globalThis.addEventListener('arsip-diperbarui', function arsipTiba() {
    if (!isi.isConnected) { globalThis.removeEventListener('arsip-diperbarui', arsipTiba); return }
    if (keadaanPeta.dimuat) perbaruiLapisan()
  })

  /* -------------------------------------------------------------- muat */

  async function muat() {
    if (keadaanPeta.dimuat) return

    if (keadaan.demo) {
      const { UNIT_CONTOH } = await import('../lib/peta-upt-contoh.js')
      keadaanPeta.unit = sebarBerimpit(UNIT_CONTOH.map(([nama, jenis, kanwil, provinsi, , lat, lon]) =>
        ({ nama, jenis, kanwil, provinsi, lat, lon })))
      keadaanPeta.dimuat = true
      gambar()
      perbaruiSubjudul()
      return
    }

    try {
      const baris = await ambil('upt', {
        select: 'nama_upt,jenis_upt,kanwil,provinsi,latitude,longitude,coordinate_quality',
        aktif: 'eq.true',
        limit: 1000,
      }) || []

      keadaanPeta.unit = baris
        .filter((u) => u.latitude != null && u.longitude != null)
        .map((u) => ({
          nama: u.nama_upt,
          jenis: u.jenis_upt,
          kanwil: u.kanwil,
          provinsi: u.provinsi,
          lat: Number(u.latitude),
          lon: Number(u.longitude),
          gedung: ['Alamat gedung', 'Terverifikasi'].includes(u.coordinate_quality),
        }))
      sebarBerimpit(keadaanPeta.unit)

      if (!keadaanPeta.unit.length) {
        roti('Data induk unit terbaca kosong. Peta digambar tanpa titik.', 'sedang', 6000)
      }
    } catch (galat) {
      keadaanPeta.galat = pesanRamah(galat)
    }

    keadaanPeta.dimuat = true
    gambar()
    perbaruiSubjudul()
  }

  function perbaruiSubjudul() {
    if (tertanam) return
    const bilah = document.getElementById('bilah-sub')
    if (bilah) bilah.textContent = subjudul()
  }

  function subjudul() {
    const jumlah = keadaanPeta.unit.length
    return jumlah
      ? `${angka(jumlah)} Lapas, Rutan, LPKA, dan Bapas di seluruh Indonesia`
      : 'Memuat data induk unit…'
  }

  gambar()
  muat()

  return { judul: 'Peta Sebaran', sub: subjudul() }
}

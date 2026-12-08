/**
 * Pencocokan koordinat UPT dengan OpenStreetMap (8 Desember 2026).
 *
 * Sebagian besar koordinat UPT masih titik pusat kota atau kabupaten. Di
 * OpenStreetMap banyak Lapas, Rutan, LPKA, dan Bapas sudah dipetakan sampai
 * gedungnya. Modul ini menarik semuanya sekali jalan dari Overpass API (dari
 * peramban pengguna, bukan peladen), lalu mencocokkan namanya dengan data
 * induk.
 *
 * Kecocokan dinilai dari tiga hal sekaligus, dan yang lolos sebagai "kuat"
 * harus memenuhi ketiganya:
 *   1. jenis unit sama (Lapas / Rutan / LPKA / Bapas / Cabang Rutan),
 *   2. penanda khusus sama (perempuan, narkotika, terbuka, pemuda, anak),
 *   3. nama tempatnya sama, dan titiknya tidak lebih dari 60 km dari titik
 *      pusat wilayah yang tersimpan (penjaga terhadap kota yang namanya
 *      kebetulan sama di provinsi lain).
 * Satu fitur OSM yang cocok dengan dua unit, atau satu unit dengan dua fitur
 * yang sama kuat, diturunkan menjadi "ragu" dan diserahkan ke pemeriksa.
 */

export const OVERPASS = 'https://overpass-api.de/api/interpreter'
export const NOMINATIM = 'https://nominatim.openstreetmap.org/search'

const KUERI = `[out:json][timeout:120];
area["ISO3166-1"="ID"][admin_level=2]->.id;
(
  nwr["amenity"="prison"](area.id);
  nwr["name"~"^(lapas|rutan|lpka|bapas|lembaga pemasyarakatan|rumah tahanan|balai pemasyarakatan|lembaga pembinaan khusus anak|cabang rumah tahanan|cabang rutan)",i](area.id);
);
out center tags;`

const GANTI = [
  // Kelas ditulis dengan banyak cara: "Kelas II B", "Klas IIA", "Kls 2B", "Kelas II-A", "Tingkat II".
  [/\b(kelas|klas|kls|tingkat)\s*(i{1,3}|iv|[1-4])\s*[-. ]?\s*([ab])?\b/g, ' '],
  [/\b(permasyarakatan|pemasyaraktan|pemasyarakataan|permasyarkatan)\b/g, 'pemasyarakatan'],
  [/\blp\b/g, ' lapas '],
  [/\blpp\b/g, ' lapas perempuan '],
  [/\bprison\b/g, ' '],
  [/lembaga pembinaan khusus anak/g, ' lpka '],
  [/lembaga pemasyarakatan/g, ' lapas '],
  [/cabang rumah tahanan negara|cabang rumah tahanan|cabang rutan|cabrutan/g, ' cabrut '],
  [/rumah tahanan negara|rumah tahanan/g, ' rutan '],
  [/balai pemasyarakatan/g, ' bapas '],
  [/\bwanita\b/g, ' perempuan '],
  [/\bnarkoba\b/g, ' narkotika '],
]

const JENIS = ['lpka', 'cabrut', 'lapas', 'rutan', 'bapas']
const PENANDA = ['perempuan', 'narkotika', 'terbuka', 'pemuda', 'anak']
const ABAIKAN = new Set(['kelas', 'i', 'ii', 'iia', 'iib', 'iii', 'iv', 'negara', 'kls', 'klas', 'ke',
  'kab', 'kabupaten', 'kota', 'khusus', 'dan', 'di', 'the', 'prison', 'penjara', 'kantor', 'upt'])

/** Memecah nama menjadi jenis, penanda, dan kata tempat. */
export function urai(nama) {
  let s = ` ${String(nama || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')} `
  s = s.replace(/[^a-z0-9 ]+/g, ' ')
  for (const [pola, ganti] of GANTI) s = s.replace(pola, ganti)
  const kata = s.split(/\s+/).filter(Boolean)
  const jenis = JENIS.find((j) => kata.includes(j)) || null
  const penanda = PENANDA.filter((p) => kata.includes(p)).sort().join(',')
  const tempat = kata.filter((k) => !JENIS.includes(k) && !PENANDA.includes(k) && !ABAIKAN.has(k))
  return { jenis, penanda, tempat }
}

function jarakKm(a, b) {
  const r = Math.PI / 180
  const dLat = (b.lat - a.lat) * r
  const dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

function jenisUnit(u) {
  const dariNama = urai(u.nama_upt).jenis
  if (dariNama) return dariNama
  const j = String(u.jenis_upt || '').toLowerCase()
  return JENIS.find((x) => j.includes(x)) || null
}

/** Menarik seluruh fitur kandidat dari Overpass. */
export async function tarikOsm() {
  const r = await fetch(OVERPASS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(KUERI)}`,
  })
  if (!r.ok) throw new Error(`OpenStreetMap menjawab ${r.status}. Coba lagi beberapa menit lagi.`)
  const json = await r.json()
  // Overpass bisa menjawab 200 dengan pesan penolakan (misalnya jaringan
  // diblokir karena dipakai bersama banyak pengguna).
  if (!Array.isArray(json.elements) || json.remark?.includes('error')) {
    throw new Error(json.error || json.remark || 'Overpass menolak permintaan.')
  }
  return (json.elements || [])
    .map((e) => {
      const lat = e.lat ?? e.center?.lat
      const lon = e.lon ?? e.center?.lon
      const t = e.tags || {}
      const nama = t.name || t['name:id'] || t.official_name || ''
      if (lat == null || lon == null || !nama) return null
      const semuaNama = [nama, t.official_name, t.alt_name, t['name:id'], t.short_name].filter(Boolean)
      return {
        id: `${e.type}/${e.id}`,
        nama,
        lat: Number(lat),
        lon: Number(lon),
        penjara: t.amenity === 'prison',
        urai: semuaNama.map(urai),
        alamat: [t['addr:street'], t['addr:housenumber'], t['addr:city']].filter(Boolean).join(' '),
      }
    })
    .filter(Boolean)
}

/** Nilai kecocokan satu unit dengan satu fitur, 0..1. */
function nilai(u, uu, f) {
  let terbaik = 0
  for (const fo of f.urai) {
    const jenisF = fo.jenis || (f.penjara ? '?' : null)
    if (!jenisF) continue
    if (jenisF !== '?' && jenisF !== uu.jenis) continue
    if (fo.penanda !== uu.penanda) continue
    if (!uu.tempat.length || !fo.tempat.length) continue
    const setF = new Set(fo.tempat)
    const semua = uu.tempat.every((k) => setF.has(k))
    if (!semua) continue
    let n = uu.tempat.length === fo.tempat.length ? 1 : 0.85
    if (jenisF === '?') n -= 0.25
    if (n > terbaik) terbaik = n
  }
  return terbaik
}

/**
 * Mencocokkan daftar unit dengan fitur OSM.
 * Mengembalikan { kuat: [...], ragu: [...], tidak: [...] }; tiap butir
 * { unit, fitur, nilai, km, alasan }.
 */
export function cocokkan(unit, fitur) {
  const hasil = []
  for (const u of unit) {
    const uu = { ...urai(u.nama_upt), jenis: jenisUnit(u) }
    const titik = { lat: Number(u.latitude), lon: Number(u.longitude) }
    const calon = []
    for (const f of fitur) {
      const n = nilai(u, uu, f)
      if (!n) continue
      const km = Number.isFinite(titik.lat) ? jarakKm(titik, f) : 0
      if (km > 150) continue
      calon.push({ fitur: f, nilai: n, km })
    }
    calon.sort((a, b) => b.nilai - a.nilai || a.km - b.km)
    hasil.push({ unit: u, calon })
  }

  // Satu fitur yang menjadi calon terbaik bagi lebih dari satu unit.
  const pemakai = new Map()
  for (const h of hasil) {
    const f = h.calon[0]?.fitur
    if (f) pemakai.set(f.id, (pemakai.get(f.id) || 0) + 1)
  }

  const kuat = []
  const ragu = []
  const tidak = []
  for (const h of hasil) {
    const [a, b] = h.calon
    if (!a) { tidak.push({ unit: h.unit }); continue }
    const butir = { unit: h.unit, fitur: a.fitur, nilai: a.nilai, km: a.km, calon: h.calon.slice(0, 4) }
    const kembar = b && Math.abs(b.nilai - a.nilai) < 0.1 && jarakKm(a.fitur, b.fitur) > 0.5
    if (pemakai.get(a.fitur.id) > 1) butir.alasan = 'Fitur yang sama cocok untuk lebih dari satu unit.'
    else if (kembar) butir.alasan = 'Ada lebih dari satu tempat dengan nama serupa.'
    else if (a.nilai < 0.85) butir.alasan = 'Nama di OpenStreetMap tidak menyebut jenis unit.'
    else if (a.km > 60) butir.alasan = `Berjarak ${Math.round(a.km)} km dari titik tersimpan.`
    if (butir.alasan) ragu.push(butir)
    else kuat.push(butir)
  }
  return { kuat, ragu, tidak }
}

/** Pencarian satu unit lewat Nominatim, untuk unit yang tidak ditemukan. */
export async function cariNominatim(teks) {
  const url = `${NOMINATIM}?format=jsonv2&countrycodes=id&limit=6&accept-language=id&q=${encodeURIComponent(teks)}`
  const r = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error(`Pencarian OpenStreetMap menjawab ${r.status}.`)
  const json = await r.json()
  return json.map((x) => ({
    nama: x.display_name,
    lat: Number(x.lat),
    lon: Number(x.lon),
    jenis: x.type,
  }))
}

const tunggu = (ms) => new Promise((r) => setTimeout(r, ms))

function dariNominatim(x) {
  const nama = x.name || String(x.display_name || '').split(',')[0]
  return {
    id: `${x.osm_type}/${x.osm_id}`,
    nama,
    lat: Number(x.lat),
    lon: Number(x.lon),
    penjara: x.type === 'prison',
    urai: [urai(nama)],
    alamat: [x.address?.road, x.address?.house_number, x.address?.city || x.address?.town || x.address?.county]
      .filter(Boolean).join(' '),
  }
}

/**
 * Jalan sandaran bila Overpass tidak bisa dipakai (8 Desember 2026: jaringan
 * kantor diblokir Overpass). Untuk setiap titik wilayah unit, Nominatim
 * ditanya tempat bertipe penjara dan "Balai Pemasyarakatan" di dalam kotak
 * ±0,4 derajat di sekitarnya. Kebijakan Nominatim membatasi satu permintaan
 * per detik, jadi ini berjalan beberapa menit; `kabar` dipanggil tiap langkah.
 */
export async function sapuNominatim(unit, kabar = () => {}) {
  const titik = new Map()
  for (const u of unit) {
    const lat = Number(u.latitude)
    const lon = Number(u.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const k = `${(Math.round(lat * 4) / 4).toFixed(2)},${(Math.round(lon * 4) / 4).toFixed(2)}`
    if (!titik.has(k)) titik.set(k, { lat, lon })
  }
  const kueri = ['prison', 'Balai Pemasyarakatan']
  const tugas = [...titik.values()].flatMap((t) => kueri.map((q) => ({ ...t, q })))
  const fitur = new Map()
  let gagalBeruntun = 0
  let selesai = 0
  let berhenti = null

  // Permintaan dimulai paling cepat satu per detik (kebijakan Nominatim),
  // tetapi tidak menunggu jawaban sebelumnya: jawaban Nominatim dari
  // Indonesia butuh 2-3 detik, dan menunggunya membuat penyisiran tiga kali
  // lebih lama. Paling banyak tiga permintaan berjalan bersamaan.
  const jalankan = async (t) => {
    const d = 0.4
    const kotak = [t.lon - d, t.lat + d, t.lon + d, t.lat - d].map((x) => x.toFixed(3)).join(',')
    const url = `${NOMINATIM}?format=jsonv2&countrycodes=id&limit=40&bounded=1&addressdetails=1`
      + `&viewbox=${kotak}&q=${encodeURIComponent(t.q)}`
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } })
      if (!r.ok) throw new Error(String(r.status))
      for (const x of await r.json()) {
        const f = dariNominatim(x)
        if (f.nama && Number.isFinite(f.lat)) fitur.set(f.id, f)
      }
      gagalBeruntun = 0
    } catch {
      gagalBeruntun += 1
      if (gagalBeruntun >= 8) berhenti = new Error('Pencarian OpenStreetMap berhenti menjawab. Coba lagi nanti.')
    }
    selesai += 1
    kabar(selesai, tugas.length, fitur.size)
  }

  const berjalan = new Set()
  for (const t of tugas) {
    if (berhenti) throw berhenti
    while (berjalan.size >= 3) await Promise.race(berjalan)
    const p = jalankan(t).finally(() => berjalan.delete(p))
    berjalan.add(p)
    await tunggu(gagalBeruntun ? 3000 : 1050)
  }
  await Promise.all(berjalan)
  if (berhenti) throw berhenti
  return [...fitur.values()]
}

export const WIKIDATA = 'https://query.wikidata.org/sparql'

/**
 * Sumber utama sejak 8 Desember 2026: Wikidata memuat hampir 500 Lapas, Rutan,
 * dan LPKA di Indonesia beserta koordinat gedungnya (data CC0, boleh
 * disimpan). Satu permintaan, beberapa detik.
 */
export async function tarikWikidata() {
  const kueri = `SELECT ?i ?l ?c WHERE {
    { ?i wdt:P31/wdt:P279* wd:Q40357 } UNION
    { ?i rdfs:label ?x FILTER(lang(?x) = "id" && REGEX(?x, "^(lapas|rutan|lpka|bapas|lembaga pemasyarakatan|rumah tahanan|balai pemasyarakatan|cabang rutan|lembaga pembinaan khusus anak)", "i")) }
    ?i wdt:P17 wd:Q252; wdt:P625 ?c.
    OPTIONAL { ?i rdfs:label ?l FILTER(lang(?l) = "id") }
  }`
  const r = await fetch(`${WIKIDATA}?format=json&query=${encodeURIComponent(kueri)}`, {
    headers: { Accept: 'application/sparql-results+json' },
  })
  if (!r.ok) throw new Error(`Wikidata menjawab ${r.status}.`)
  const json = await r.json()
  const peta = new Map()
  for (const b of json.results?.bindings || []) {
    const m = /Point\((-?[\d.]+) (-?[\d.]+)\)/.exec(b.c?.value || '')
    const nama = b.l?.value
    if (!m || !nama) continue
    const id = `wikidata/${b.i.value.split('/').pop()}`
    peta.set(id, {
      id,
      nama,
      lat: Number(m[2]),
      lon: Number(m[1]),
      penjara: true,
      urai: [urai(nama)],
      alamat: '',
    })
  }
  return [...peta.values()]
}

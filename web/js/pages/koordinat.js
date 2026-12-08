/**
 * Koordinat UPT.
 *
 * Alat verifikasi titik, satu unit pada satu waktu.
 *
 * Keadaan yang melahirkan halaman ini: dari 531 unit, 530 koordinatnya masih
 * berupa titik pusat kota atau kabupaten yang diambil dari dataset geocode
 * administratif, bukan alamat gedungnya. Peta Sebaran menyatakan itu di layar
 * dan tidak menyembunyikannya — tetapi menyatakan sebuah cacat tidak
 * memperbaikinya. Yang memperbaikinya adalah seseorang yang membuka unit satu
 * per satu, membandingkan titiknya dengan alamat yang ia tahu, lalu
 * membetulkan atau membenarkannya.
 *
 * Tiga keputusan yang menentukan isi berkas ini:
 *
 *   Pratinjaunya digambar dari garis pantai yang sama dengan Peta Sebaran,
 *   bukan dari ubin peta luar. Alasannya sama persis: aplikasi ini tidak
 *   menarik apa pun dari peladen pihak ketiga, dan peta yang bergantung
 *   padanya akan kosong justru di jaringan kantor yang memblokirnya. Yang bisa
 *   diperiksa dengan pratinjau ini memang terbatas — apakah titiknya jatuh di
 *   pulau yang benar, di provinsi yang benar, di sisi yang benar. Itu sudah
 *   menangkap kelas kesalahan yang paling sering: bujur dan lintang tertukar,
 *   atau tanda minus hilang.
 *
 *   Memverifikasi tanpa mengubah adalah tindakan yang sah dan punya tombolnya
 *   sendiri. Sebagian besar unit koordinatnya memang sudah cukup baik; yang
 *   dibutuhkan hanya seseorang yang menyatakan sudah memeriksanya. Kalau
 *   satu-satunya jalan menandai "sudah diperiksa" adalah mengubah angkanya,
 *   tidak akan ada yang tertandai.
 *
 *   Angka yang mustahil ditolak di sini, bukan di basis data. Lintang di luar
 *   -11..6 dan bujur di luar 95..142 berada di luar Indonesia, dan titik yang
 *   jatuh di Samudra Hindia tidak akan pernah terlihat salah oleh siapa pun
 *   yang tidak kebetulan membuka petanya.
 */

import { kartu, keping, tombol, roti } from '../ui/komponen.js'
import { amankan, angka, persen, jarakWaktu, tanggalJam } from '../lib/format.js'
import { ikon } from '../lib/ikon.js'
import { ambil, perbarui, pesanRamah, profilSekarang } from '../lib/api.js'
import { DARATAN, TETANGGA } from '../lib/peta-indonesia.js'
import { tarikOsm, tarikWikidata, sapuNominatim, cocokkan, cariNominatim } from '../lib/cocok-osm.js'

/*
   Pemeriksaan sampai gedung (8 Desember 2026).

   Pratinjau garis pantai hanya bisa menjawab "pulaunya benar atau tidak".
   Untuk memindahkan titik ke gedung unit, halaman ini kini juga punya peta
   citra satelit yang bisa ditekan (titik pindah ke tempat yang ditekan),
   pencarian nama unit di OpenStreetMap, dan pencocokan otomatis seluruh unit
   sekaligus dengan Lapas, Rutan, LPKA, dan Bapas yang sudah dipetakan di
   OpenStreetMap. Unit yang sudah diperiksa manusia tidak pernah ditimpa oleh
   pencocokan otomatis.
*/
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/'
const LAPIS_CITRA = {
  satelit: ['World_Imagery', 'Reference/World_Transportation', 'Reference/World_Boundaries_and_Places'],
  jalan: ['World_Street_Map'],
}

/** Mutu koordinat, dari yang paling dipercaya ke yang paling perlu diperiksa. */
const MUTU = [
  { nama: 'Terverifikasi', nada: 'positif', ket: 'Sudah dicocokkan dengan alamat gedungnya.' },
  { nama: 'Alamat gedung', nada: 'positif', ket: 'Titik diambil dari alamat unit, belum ditandatangani pemeriksa.' },
  { nama: 'Pusat kota/kabupaten—kandidat', nada: 'sedang', ket: 'Titik pusat wilayah dari dataset administratif.' },
  { nama: 'Titik wilayah—warisan unit terdekat', nada: 'tinggi', ket: 'Diwarisi dari unit lain di tempat yang sama.' },
  { nama: 'Pusat provinsi—perlu verifikasi', nada: 'kritis', ket: 'Hanya titik pusat provinsi. Kesalahannya bisa ratusan kilometer.' },
]

const nadaMutu = (nama) => MUTU.find((m) => m.nama === nama)?.nada || 'netral'

/** Batas kewajaran koordinat Indonesia, sedikit lebih longgar dari kotak daratan. */
const SAH = { latMin: -11.5, latMaks: 6.5, lonMin: 94.5, lonMaks: 141.5 }

const keadaanKoordinat = {
  dimuat: false,
  sibuk: false,
  galat: null,
  unit: [],
  dipilih: null,
  cari: '',
  saringMutu: 'Semua mutu',
  saringKanwil: 'Seluruh Indonesia',
  hanyaBelum: true,
  /** Peta citra pemilih titik. */
  citra: { z: 16, lapis: 'satelit' },
  /** Titik yang sedang disusun untuk unit terpilih, sebelum disimpan. */
  draf: null,
  /** Pencocokan otomatis dengan OpenStreetMap. */
  osm: { status: 'diam', hasil: null, pilih: new Set(), pesan: '', progres: 0 },
  /** Hasil pencarian satu unit di OpenStreetMap. */
  nominatim: { id: null, memuat: false, daftar: [], pesan: '' },
}

/* ------------------------------------------------------------ peta citra */

const keX = (lon, z) => ((lon + 180) / 360) * 2 ** z * 256
const keY = (lat, z) => {
  const r = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z * 256
}
const dariX = (x, z) => (x / (2 ** z * 256)) * 360 - 180
const dariY = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (2 ** z * 256)))) * 180) / Math.PI

/**
 * Peta citra berpusat pada satu titik. Menekan peta memindahkan titik ke
 * tempat yang ditekan. Unit lain di sekitarnya ikut digambar, supaya unit
 * yang berimpit (Lapas dan Bapas di titik pusat kota yang sama) langsung
 * terlihat.
 */
function petaCitra(lat, lon, u) {
  const { z, lapis } = keadaanKoordinat.citra
  const px = keX(lon, z)
  const py = keY(lat, z)
  const LEBAR = 700
  const TINGGI = 190
  const ubin = []
  for (let ty = Math.floor((py - TINGGI) / 256); ty <= Math.floor((py + TINGGI) / 256); ty++) {
    for (let tx = Math.floor((px - LEBAR) / 256); tx <= Math.floor((px + LEBAR) / 256); tx++) {
      for (const l of LAPIS_CITRA[lapis]) {
        ubin.push(`<img alt="" draggable="false" loading="lazy" referrerpolicy="no-referrer"
          src="${ESRI}${l}/MapServer/tile/${z}/${ty}/${tx}"
          style="left:calc(50% + ${(tx * 256 - px).toFixed(1)}px);top:calc(50% + ${(ty * 256 - py).toFixed(1)}px)">`)
      }
    }
  }
  const sekitar = keadaanKoordinat.unit
    .filter((x) => x.id !== u.id && titikSah(x.latitude, x.longitude))
    .map((x) => ({ x, dx: keX(Number(x.longitude), z) - px, dy: keY(Number(x.latitude), z) - py }))
    .filter((t) => Math.abs(t.dx) < LEBAR && Math.abs(t.dy) < TINGGI)
    .slice(0, 30)

  return `
    <div class="koordinat-citra" data-peran="peta-citra" title="Tekan peta untuk memindahkan titik ke gedung unit">
      <div class="koordinat-citra-ubin">${ubin.join('')}</div>
      ${sekitar.map((t) => `
        <span class="koordinat-tetangga" style="left:calc(50% + ${t.dx.toFixed(1)}px);top:calc(50% + ${t.dy.toFixed(1)}px)"
              title="${amankan(t.x.nama_upt)}"><i></i>${amankan(t.x.nama_upt)}</span>`).join('')}
      <span class="koordinat-penanda" aria-hidden="true"></span>
      <div class="koordinat-citra-kendali">
        <button type="button" class="tbl ikon kecil" data-aksi="citra-perbesar" title="Perbesar">${ikon('tambah')}</button>
        <button type="button" class="tbl ikon kecil" data-aksi="citra-perkecil" title="Perkecil">${ikon('kurang')}</button>
        <button type="button" class="tbl kecil" data-aksi="citra-lapis">${lapis === 'satelit' ? 'Jalan' : 'Satelit'}</button>
      </div>
      <span class="koordinat-citra-atribusi">Citra © Esri, Maxar, Earthstar Geographics · tingkat ${z}</span>
    </div>`
}


/* ------------------------------------------------------------------- muat */

async function muat(keadaan) {
  if (keadaan.demo) {
    const { UNIT_CONTOH } = await import('../lib/peta-upt-contoh.js')
    keadaanKoordinat.unit = UNIT_CONTOH.map(([nama, jenis, kanwil, provinsi, kabupaten, lat, lon], i) => ({
      id: `demo-${i}`,
      nama_upt: nama,
      jenis_upt: jenis,
      kanwil,
      provinsi,
      kabupaten_kota: kabupaten,
      latitude: lat,
      longitude: lon,
      coordinate_quality: i === 0 ? 'Terverifikasi' : 'Pusat kota/kabupaten—kandidat',
      coordinate_source: 'Kandidat pusat wilayah dari dataset geocode administratif',
      coordinate_verified_at: i === 0 ? new Date().toISOString() : null,
      coordinate_verified_by: i === 0 ? 'peraga' : null,
      catatan_verifikasi: null,
      alamat: null,
    }))
    keadaanKoordinat.dimuat = true
    return
  }

  const baris = await ambil('upt', {
    select: 'id,nama_upt,jenis_upt,kanwil,provinsi,kabupaten_kota,alamat,latitude,longitude,'
      + 'coordinate_quality,coordinate_source,coordinate_score,coordinate_verified_at,'
      + 'coordinate_verified_by,catatan_verifikasi,location_hint',
    aktif: 'eq.true',
    order: 'nama_upt.asc',
    limit: 1000,
  }) || []

  keadaanKoordinat.unit = baris
  keadaanKoordinat.dimuat = true
}

/* --------------------------------------------------------------- penyaring */

function saring() {
  const kata = keadaanKoordinat.cari.trim().toLowerCase()
  return keadaanKoordinat.unit
    .filter((u) => keadaanKoordinat.saringKanwil.startsWith('Seluruh') || u.kanwil === keadaanKoordinat.saringKanwil)
    .filter((u) => keadaanKoordinat.saringMutu.startsWith('Semua') || u.coordinate_quality === keadaanKoordinat.saringMutu)
    .filter((u) => !keadaanKoordinat.hanyaBelum || !u.coordinate_verified_at)
    .filter((u) => !kata || [u.nama_upt, u.provinsi, u.kabupaten_kota, u.kanwil]
      .filter(Boolean).join(' ').toLowerCase().includes(kata))
    .slice(0, 300)
}

/* ---------------------------------------------------------------- pratinjau */

/**
 * Peta kecil yang memusatkan pandangan pada satu titik.
 *
 * Lebar pandangnya tetap enam derajat — kira-kira 660 km — bukan menyesuaikan
 * isi. Skala yang berubah-ubah membuat dua unit yang diperiksa berurutan
 * tampil pada perbesaran berbeda, dan mata kehilangan pembanding yang justru
 * dibutuhkan untuk menilai apakah titiknya masuk akal.
 */
function pratinjau(lat, lon) {
  const lebar = 6
  const tinggi = lebar * 0.62
  const x = lon - lebar / 2
  const y = -lat - tinggi / 2

  const jalur = (d) => d.replace(/([ML])(-?[\d.]+) (-?[\d.]+)/g, (_, huruf, bujur, lintang) =>
    `${huruf}${bujur} ${-Number(lintang)}`)

  return `
    <div class="koordinat-peta">
      <svg viewBox="${x} ${y} ${lebar} ${tinggi}" preserveAspectRatio="xMidYMid meet"
           role="img" aria-label="Pratinjau letak titik pada garis pantai Indonesia">
        <g class="peta-tetangga">${TETANGGA.map((d) => `<path d="${jalur(d)}"/>`).join('')}</g>
        <g class="peta-halo">${DARATAN.map((d) => `<path d="${jalur(d)}"/>`).join('')}</g>
        <g class="peta-daratan">${DARATAN.map((d) => `<path d="${jalur(d)}"/>`).join('')}</g>
        <g class="koordinat-silang">
          <line x1="${x}" y1="${-lat}" x2="${x + lebar}" y2="${-lat}"/>
          <line x1="${lon}" y1="${y}" x2="${lon}" y2="${y + tinggi}"/>
          <circle cx="${lon}" cy="${-lat}" r="0.09"/>
          <circle class="denyut" cx="${lon}" cy="${-lat}" r="0.09"/>
        </g>
      </svg>
      <span class="koordinat-skala">bidang pandang ± 660 km</span>
    </div>`
}

/* ------------------------------------------------------------------ rincian */

function rincian(u, bolehUbah) {
  const draf = keadaanKoordinat.draf?.id === u.id ? keadaanKoordinat.draf : null
  const latKini = draf ? draf.lat : Number(u.latitude)
  const lonKini = draf ? draf.lon : Number(u.longitude)
  const sah = titikSah(u.latitude, u.longitude)
  const cariTeks = [u.nama_upt, u.kabupaten_kota].filter(Boolean).join(' ')
  const nom = keadaanKoordinat.nominatim.id === u.id ? keadaanKoordinat.nominatim : null
  const mutu = MUTU.find((m) => m.nama === u.coordinate_quality)

  return `
    <div class="kasus-kepala">
      <div class="kasus-kepala-teks">
        <span class="label-mono">${amankan(u.jenis_upt || 'UPT')}</span>
        <h3>${amankan(u.nama_upt)}</h3>
        <div class="baris gap-6" style="margin-top:6px">
          ${keping(u.coordinate_quality || 'Tanpa keterangan mutu', nadaMutu(u.coordinate_quality))}
          ${u.coordinate_verified_at
            ? keping(`Diperiksa ${jarakWaktu(u.coordinate_verified_at)}`, 'positif', true)
            : keping('Belum diperiksa', 'sedang', true)}
        </div>
        <p class="mini-teks samar-teks" style="margin-top:6px">
          ${amankan([u.kabupaten_kota, u.provinsi].filter(Boolean).join(', ') || '—')}<br>
          ${amankan(u.kanwil || '')}
        </p>
      </div>
    </div>

    ${sah ? '' : `
      <div class="pesan" data-nada="kritis" style="margin-bottom:13px">
        ${ikon('peringatan')}
        <div>
          <b>Koordinat ini di luar wilayah Indonesia.</b>
          Penyebab yang paling sering: bujur dan lintang tertukar, atau tanda minus pada
          lintang hilang. Titik ini tidak akan tergambar benar di Peta Sebaran.
        </div>
      </div>`}

    ${titikSah(latKini, lonKini) ? petaCitra(latKini, lonKini, u) : ''}
    ${draf ? `
      <div class="pesan" data-nada="aksen" style="margin-top:8px">
        ${ikon('lapangan')}
        <div>Titik baru dipilih: <b class="angka">${latKini.toFixed(6)}, ${lonKini.toFixed(6)}</b>
          (${amankan(draf.asal)}). Belum tersimpan — tekan <b>Simpan dan tandai diperiksa</b>.</div>
      </div>` : ''}

    <div class="baris gap-6" style="flex-wrap:wrap;margin:10px 0 4px">
      ${bolehUbah ? `<button type="button" class="tbl kecil" data-aksi="cari-osm"${nom?.memuat ? ' disabled' : ''}>
        ${ikon('cari')}${nom?.memuat ? 'Mencari…' : 'Cari nama unit di OpenStreetMap'}</button>` : ''}
      <a class="tbl kecil samar" target="_blank" rel="noopener noreferrer"
         href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(cariTeks)}">${ikon('tautan')}Cari di Google Maps</a>
      <a class="tbl kecil samar" target="_blank" rel="noopener noreferrer"
         href="https://www.google.com/maps?q=${latKini},${lonKini}">${ikon('tautan')}Lihat titik ini di Google Maps</a>
    </div>
    ${nom && !nom.memuat ? (nom.daftar.length ? `
      <ul class="koordinat-calon">
        ${nom.daftar.map((c, i) => `
          <li><span>${amankan(c.nama)}</span>
            <button type="button" class="tbl kecil" data-aksi="pakai-calon" data-i="${i}">Pakai titik ini</button></li>`).join('')}
      </ul>` : `<p class="mini-teks samar-teks">${amankan(nom.pesan || 'Tidak ada hasil di OpenStreetMap untuk nama ini.')}</p>`) : ''}

    ${pratinjau(latKini || 0, lonKini || 0)}

    <div class="siklus-bagian">
      <div class="siklus-bagian-kop"><span class="label-mono">Titik sekarang</span></div>
      <dl class="riwayat-ringkas">
        <div><dt>Lintang</dt><dd class="angka">${Number(u.latitude ?? 0).toFixed(6)}</dd></div>
        <div><dt>Bujur</dt><dd class="angka">${Number(u.longitude ?? 0).toFixed(6)}</dd></div>
        <div><dt>Asal titik</dt><dd>${amankan(u.coordinate_source || '—')}</dd></div>
        <div><dt>Alamat tercatat</dt><dd>${amankan(u.alamat || 'belum ada')}</dd></div>
      </dl>
      ${mutu ? `<p class="mini-teks samar-teks" style="margin-top:9px">${amankan(mutu.ket)}</p>` : ''}
      ${u.coordinate_verified_at ? `
        <p class="mini-teks samar-teks" style="margin-top:6px">
          Diperiksa ${amankan(tanggalJam(u.coordinate_verified_at))}
          oleh ${amankan(u.coordinate_verified_by || '—')}
          ${u.catatan_verifikasi ? ` — ${amankan(u.catatan_verifikasi)}` : ''}
        </p>` : ''}
    </div>

    ${bolehUbah ? `
      <div class="siklus-bagian">
        <div class="siklus-bagian-kop"><span class="label-mono">Perbaiki titik</span></div>
        <div class="borang-kisi" data-peran="borang-koordinat">
          <label class="bidang">
            <span class="label-mono">Lintang</span>
            <input class="masukan" type="number" step="0.000001" data-bidang="latitude"
                   value="${draf ? latKini : Number(u.latitude ?? 0)}">
            <span class="mini-teks samar-teks">Negatif di selatan khatulistiwa.</span>
          </label>
          <label class="bidang">
            <span class="label-mono">Bujur</span>
            <input class="masukan" type="number" step="0.000001" data-bidang="longitude"
                   value="${draf ? lonKini : Number(u.longitude ?? 0)}">
            <span class="mini-teks samar-teks">Antara 95 dan 141 untuk Indonesia.</span>
          </label>
          <label class="bidang">
            <span class="label-mono">Mutu titik</span>
            <select class="pilihan" data-bidang="coordinate_quality">
              ${MUTU.map((m) => `<option${m.nama === (draf ? 'Terverifikasi' : u.coordinate_quality) ? ' selected' : ''}>${amankan(m.nama)}</option>`).join('')}
            </select>
          </label>
          <label class="bidang">
            <span class="label-mono">Alamat gedung</span>
            <input class="masukan" type="text" data-bidang="alamat" value="${amankan(u.alamat || '')}"
                   placeholder="Jalan, nomor, kelurahan">
          </label>
          <label class="bidang penuh">
            <span class="label-mono">Catatan pemeriksaan</span>
            <textarea class="masukan area" rows="2" data-bidang="catatan_verifikasi"
              placeholder="Dari mana titik ini diperoleh, dan apa yang dicocokkan.">${amankan(draf ? `Titik ditetapkan dari ${draf.asal}.` : (u.catatan_verifikasi || ''))}</textarea>
          </label>
        </div>

        <div class="baris gap-6" style="margin-top:13px">
          ${tombol({
            label: 'Simpan dan tandai diperiksa', ikon: 'centang', gaya: 'utama',
            aksi: 'simpan-koordinat', nonaktif: keadaanKoordinat.sibuk,
          })}
          ${tombol({
            label: 'Sudah benar, tandai saja', ikon: 'keputusan',
            aksi: 'tandai-benar', nonaktif: keadaanKoordinat.sibuk,
          })}
        </div>
        <p class="mini-teks samar-teks" style="margin-top:8px">
          Tombol kedua menandai titiknya sudah diperiksa tanpa mengubah angkanya — sebagian
          besar unit memang hanya butuh itu.
        </p>
      </div>` : `
      <div class="pesan" data-nada="aksen">
        ${ikon('gembok')}
        <div>Peran Anda dapat membaca koordinat, tetapi tidak mengubahnya.</div>
      </div>`}`
}

function titikSah(lat, lon) {
  const a = Number(lat)
  const b = Number(lon)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false
  return a >= SAH.latMin && a <= SAH.latMaks && b >= SAH.lonMin && b <= SAH.lonMaks
}

/* ------------------------------------------------------------------ halaman */

export function halamanKoordinat({ keadaan, isi }) {
  // Policy `upt_write_curator` menerima superadmin dan analis intelijen media.
  // Menunya sendiri hanya terbuka bagi superadmin; syarat di sini dibiarkan
  // longgar supaya kelak, bila menunya dibuka untuk analis, halamannya tidak
  // perlu ikut disunting.
  const bolehUbah = ['super_admin', 'media_intelligence_analyst'].includes(keadaan.profil?.role)

  function gambar() {
    if (keadaanKoordinat.galat) {
      isi.innerHTML = kartu({
        isi: `<div class="pesan" data-nada="kritis">${ikon('peringatan')}
          <div><b>Data induk unit gagal dimuat.</b> ${amankan(keadaanKoordinat.galat)}</div></div>`,
      })
      return
    }
    if (!keadaanKoordinat.dimuat) {
      isi.innerHTML = kartu({ isi: '<div class="rangka" style="height:420px"></div>' })
      return
    }

    const semua = keadaanKoordinat.unit
    const terlihat = saring()
    const dipilih = semua.find((u) => u.id === keadaanKoordinat.dipilih)
    const diperiksa = semua.filter((u) => u.coordinate_verified_at).length
    const takSah = semua.filter((u) => !titikSah(u.latitude, u.longitude)).length
    const kanwilAda = [...new Set(semua.map((u) => u.kanwil).filter(Boolean))].sort()

    isi.innerHTML = `
      <div class="tumpuk">
        <div class="kisi kisi-4">
          ${ubinKoordinat('Unit aktif', semua.length, 'Lapas, Rutan, LPKA, Bapas, dan lainnya')}
          ${ubinKoordinat('Sudah diperiksa', diperiksa,
            semua.length ? `${persen(diperiksa, semua.length)} dari seluruh unit` : '—',
            diperiksa ? 'positif' : 'sedang')}
          ${ubinKoordinat('Menunggu pemeriksaan', semua.length - diperiksa,
            'masih memakai titik pusat wilayah', 'sedang')}
          ${ubinKoordinat('Di luar batas Indonesia', takSah,
            takSah ? 'perlu dibetulkan segera' : 'seluruh titik masuk akal',
            takSah ? 'kritis' : 'positif')}
        </div>

        <div class="pesan" data-nada="aksen">
          ${ikon('info')}
          <div>
            <b>Yang bisa diperiksa dengan pratinjau di sini terbatas</b> — apakah titiknya jatuh
            di pulau, provinsi, dan sisi yang benar. Itu sudah cukup menangkap kesalahan yang
            paling sering terjadi: bujur dan lintang tertukar, atau tanda minus yang hilang.
            Ketepatan sampai alamat gedung dicocokkan dengan dokumen unit, bukan dengan peta ini.
          </div>
        </div>

        ${bolehUbah ? kartuOsm() : ''}

        <div class="bilah-alat">
          <label class="cari" style="max-width:250px">
            ${ikon('cari')}
            <input class="masukan" type="search" data-peran="cari-unit"
                   value="${amankan(keadaanKoordinat.cari)}"
                   placeholder="Cari unit, kabupaten, provinsi" aria-label="Cari unit">
          </label>

          <select class="pilihan" data-saring="saringKanwil" aria-label="Saring kantor wilayah"
                  style="width:auto;min-width:220px">
            ${['Seluruh Indonesia', ...kanwilAda].map((k) =>
              `<option${k === keadaanKoordinat.saringKanwil ? ' selected' : ''}>${amankan(k)}</option>`).join('')}
          </select>

          <select class="pilihan" data-saring="saringMutu" aria-label="Saring mutu titik"
                  style="width:auto;min-width:220px">
            ${['Semua mutu', ...MUTU.map((m) => m.nama)].map((m) =>
              `<option${m === keadaanKoordinat.saringMutu ? ' selected' : ''}>${amankan(m)}</option>`).join('')}
          </select>

          <button class="tbl kecil${keadaanKoordinat.hanyaBelum ? ' utama' : ''}"
                  data-aksi="hanya-belum" aria-pressed="${keadaanKoordinat.hanyaBelum}">
            ${ikon('saring')}Hanya yang belum diperiksa
          </button>

          <div class="dorong">
            <span class="mini-teks samar-teks">${angka(terlihat.length)} unit tampil</span>
          </div>
        </div>

        <div class="siklus-tata">
          <div class="siklus-antrean">
            <div class="siklus-antrean-kop">
              <span class="label-mono">Daftar unit</span>
              <span class="mini-teks samar-teks dorong">300 teratas</span>
            </div>
            <ul>${daftarUnit(terlihat)}</ul>
          </div>
          <div class="siklus-rinci">
            ${dipilih ? rincian(dipilih, bolehUbah) : `
              <div class="siklus-kosong">
                ${ikon('lapangan')}
                <h3>Pilih satu unit di sebelah kiri</h3>
                <p>Pratinjau letaknya, koordinat yang tersimpan, dan tempat membetulkannya
                   muncul di sini.</p>
              </div>`}
          </div>
        </div>
      </div>`
  }

  function kartuOsm() {
    const o = keadaanKoordinat.osm
    const baris = (b, centang) => `
      <li>
        <label>
          <input type="checkbox" data-osm-pilih="${amankan(b.unit.id)}"${centang ? ' checked' : ''}>
          <span>
            <b>${amankan(b.unit.nama_upt)}</b>
            <span class="mini-teks samar-teks">→ ${amankan(b.fitur.nama)} · bergeser ${b.km < 1 ? `${Math.round(b.km * 1000)} m` : `${b.km.toFixed(1).replace('.', ',')} km`}${b.alasan ? ` · ${amankan(b.alasan)}` : ''}</span>
          </span>
        </label>
        <a class="mini-teks" target="_blank" rel="noopener noreferrer"
           href="${b.fitur.id.startsWith('wikidata/') ? `https://www.wikidata.org/wiki/${amankan(b.fitur.id.slice(9))}` : `https://www.openstreetmap.org/${amankan(b.fitur.id)}`}">lihat</a>
      </li>`
    let isiKartu = ''
    if (o.status === 'diam') {
      isiKartu = `
        <p class="ket">Menarik seluruh Lapas, Rutan, LPKA, dan Bapas yang sudah dipetakan sampai
          gedungnya di OpenStreetMap, lalu mencocokkannya dengan nama unit di sini. Unit yang sudah
          diperiksa petugas tidak disentuh. Hasilnya ditinjau dulu sebelum diterapkan.</p>
        <button class="tbl utama" data-aksi="osm-mulai">${ikon('sinkron')}Cocokkan otomatis (Wikidata dan OpenStreetMap)</button>`
    } else if (o.status === 'memuat') {
      isiKartu = `<p class="ket">${ikon('sinkron')} <span data-peran="osm-kabar">${amankan(o.pesan || 'Menarik data OpenStreetMap… biasanya 20–60 detik.')}</span></p>
        <p class="mini-teks samar-teks">Biarkan halaman ini tetap terbuka sampai selesai.</p>`
    } else if (o.status === 'galat') {
      isiKartu = `
        <div class="pesan" data-nada="kritis">${ikon('peringatan')}<div>${amankan(o.pesan)}</div></div>
        <button class="tbl" data-aksi="osm-mulai" style="margin-top:8px">${ikon('sinkron')}Coba lagi</button>`
    } else if (o.hasil) {
      const { kuat, ragu, tidak } = o.hasil
      const dipilih = o.pilih.size
      isiKartu = `
        <div class="kisi kisi-3" style="margin-bottom:10px">
          ${ubinKoordinat('Cocok kuat', kuat.length, 'dicentang, siap diterapkan', 'positif')}
          ${ubinKoordinat('Perlu ditinjau', ragu.length, 'centang bila benar', 'sedang')}
          ${ubinKoordinat('Tidak ditemukan', tidak.length, 'perbaiki satu per satu', 'netral')}
        </div>
        ${kuat.length ? `<details open><summary class="label-mono">Cocok kuat (${kuat.length})</summary>
          <ul class="koordinat-osm">${kuat.map((b) => baris(b, o.pilih.has(b.unit.id))).join('')}</ul></details>` : ''}
        ${ragu.length ? `<details><summary class="label-mono">Perlu ditinjau (${ragu.length})</summary>
          <ul class="koordinat-osm">${ragu.map((b) => baris(b, o.pilih.has(b.unit.id))).join('')}</ul></details>` : ''}
        ${tidak.length ? `<details><summary class="label-mono">Tidak ditemukan di OpenStreetMap (${tidak.length})</summary>
          <p class="mini-teks samar-teks" style="margin:6px 0">${amankan(tidak.map((b) => b.unit.nama_upt).join(' · '))}</p></details>` : ''}
        <div class="baris gap-6" style="margin-top:12px">
          <button class="tbl utama" data-aksi="osm-terapkan"${!dipilih || o.status === 'menerapkan' ? ' disabled' : ''}>
            ${ikon('centang')}${o.status === 'menerapkan' ? `Menerapkan… ${o.progres}/${dipilih}` : `Terapkan ${angka(dipilih)} titik`}</button>
          <button class="tbl samar" data-aksi="osm-mulai"${o.status === 'menerapkan' ? ' disabled' : ''}>Ulangi pencocokan</button>
        </div>
        <p class="mini-teks samar-teks" style="margin-top:8px">Titik yang diterapkan bermutu
          "Alamat gedung" dan tetap tercatat belum diperiksa, sampai petugas menandainya.</p>`
    }
    return kartu({ judul: 'Pencocokan otomatis dengan Wikidata dan OpenStreetMap', isi: isiKartu })
  }

  async function mulaiOsm() {
    const o = keadaanKoordinat.osm
    o.status = 'memuat'
    o.pesan = ''
    gambar()
    try {
      // Wikidata dulu (cepat, lengkap untuk Lapas/Rutan/LPKA), ditambah
      // OpenStreetMap bila terjangkau (lebih banyak Bapas). Penyisiran
      // Nominatim yang lambat hanya dipakai bila keduanya gagal.
      const fitur = []
      let adaSumber = false
      try {
        fitur.push(...await tarikWikidata())
        adaSumber = true
      } catch { /* lanjut ke sumber lain */ }
      o.pesan = `Wikidata: ${angka(fitur.length)} tempat. Mencoba OpenStreetMap…`
      gambar()
      try {
        fitur.push(...await tarikOsm())
        adaSumber = true
      } catch { /* Overpass tidak terjangkau */ }
      if (!adaSumber) {
        const calonSapu = keadaanKoordinat.unit.filter((u) => !u.coordinate_verified_at)
        fitur.push(...await sapuNominatim(calonSapu, (i, n, ketemu) => {
          o.pesan = `Menyisir lewat pencarian OpenStreetMap ${i}/${n} wilayah · ${ketemu} tempat ditemukan. Perkiraan ${Math.ceil(((n - i) * 1.1) / 60)} menit lagi.`
          const el = isi.querySelector('[data-peran="osm-kabar"]')
          if (el) el.textContent = o.pesan
        }))
      }
      o.pesan = `Mencocokkan ${angka(fitur.length)} tempat dari OpenStreetMap…`
      gambar()
      // Yang sudah diperiksa petugas atau sudah bertitik gedung tidak disentuh.
      const calon = keadaanKoordinat.unit.filter((u) => !u.coordinate_verified_at && u.coordinate_quality !== 'Alamat gedung')
      o.hasil = cocokkan(calon, fitur)
      o.pilih = new Set(o.hasil.kuat.map((b) => b.unit.id))
      o.status = 'selesai'
    } catch (galat) {
      o.status = 'galat'
      o.pesan = galat?.message?.includes('Failed to fetch') || galat?.name === 'TypeError'
        ? 'OpenStreetMap tidak terjangkau dari jaringan ini. Coba dari jaringan lain atau beberapa saat lagi.'
        : (galat?.message || 'Pencocokan gagal.')
    }
    gambar()
  }

  async function terapkanOsm() {
    const o = keadaanKoordinat.osm
    const semua = [...o.hasil.kuat, ...o.hasil.ragu].filter((b) => o.pilih.has(b.unit.id))
    o.status = 'menerapkan'
    o.progres = 0
    gambar()
    let gagal = 0
    const antre = [...semua]
    const pekerja = async () => {
      while (antre.length) {
        const b = antre.shift()
        const perubahan = {
          latitude: Number(b.fitur.lat.toFixed(6)),
          longitude: Number(b.fitur.lon.toFixed(6)),
          coordinate_quality: 'Alamat gedung',
          coordinate_source: `${b.fitur.id.startsWith('wikidata/') ? 'Wikidata' : 'OpenStreetMap'}: ${b.fitur.nama} (${b.fitur.id})`,
          coordinate_score: Number(b.nilai.toFixed(2)),
          updated_at: new Date().toISOString(),
        }
        if (!b.unit.alamat && b.fitur.alamat) perubahan.alamat = b.fitur.alamat
        try {
          if (!keadaan.demo) await perbarui('upt', { id: `eq.${b.unit.id}` }, perubahan)
          Object.assign(b.unit, perubahan)
        } catch {
          gagal += 1
        }
        o.progres += 1
        const tbl = isi.querySelector('[data-aksi="osm-terapkan"]')
        if (tbl) tbl.textContent = `Menerapkan… ${o.progres}/${semua.length}`
      }
    }
    await Promise.all([pekerja(), pekerja(), pekerja(), pekerja()])
    roti(gagal
      ? `${angka(semua.length - gagal)} titik diterapkan, ${angka(gagal)} gagal disimpan.`
      : `${angka(semua.length)} titik unit dipindahkan ke gedungnya.`, gagal ? 'sedang' : 'positif', 7000)
    o.status = 'diam'
    o.hasil = null
    o.pilih = new Set()
    gambar()
  }

  function ubinKoordinat(label, nilai, kaki, nada = 'netral') {
    return `
      <div class="ubin" data-nada="${amankan(nada)}">
        <div class="ubin-label">${amankan(label)}</div>
        <div class="ubin-nilai angka">${angka(nilai)}</div>
        <div class="ubin-kaki">${amankan(kaki)}</div>
      </div>`
  }

  function daftarUnit(daftar) {
    if (!daftar.length) {
      return `<li><p class="ket" style="padding:16px 10px">
        Tidak ada unit yang cocok dengan saringan ini.</p></li>`
    }
    return daftar.map((u) => `
      <li>
        <button class="antrean-baris${u.id === keadaanKoordinat.dipilih ? ' terpilih' : ''}"
                data-pilih="${amankan(u.id)}">
          <span class="antrean-tanda" data-nada="${amankan(nadaMutu(u.coordinate_quality))}"></span>
          <span class="antrean-isi">
            <span class="antrean-judul">${amankan(u.nama_upt)}</span>
            <span class="mini-teks samar-teks">
              ${amankan([u.kabupaten_kota, u.provinsi].filter(Boolean).join(', ') || '—')}
            </span>
          </span>
          ${u.coordinate_verified_at
            ? `<span class="koordinat-tanda" title="Sudah diperiksa">${ikon('centang')}</span>`
            : !titikSah(u.latitude, u.longitude)
              ? `<span class="koordinat-tanda bahaya" title="Di luar batas Indonesia">${ikon('peringatan')}</span>`
              : ''}
        </button>
      </li>`).join('')
  }

  /* --------------------------------------------------------------- tindakan */

  async function simpan(u, { ubahAngka }) {
    const perubahan = {
      coordinate_verified_at: new Date().toISOString(),
      coordinate_verified_by: profilSekarang()?.username || 'tidak dikenali',
    }

    if (ubahAngka) {
      const borang = isi.querySelector('[data-peran="borang-koordinat"]')
      if (!borang) return
      const nilai = {}
      for (const b of borang.querySelectorAll('[data-bidang]')) nilai[b.dataset.bidang] = b.value

      const lat = Number(nilai.latitude)
      const lon = Number(nilai.longitude)
      if (!titikSah(lat, lon)) {
        roti('Koordinat itu di luar wilayah Indonesia. Periksa apakah lintang dan bujurnya '
          + 'tertukar, atau tanda minusnya hilang.', 'kritis', 7000)
        return
      }

      Object.assign(perubahan, {
        latitude: lat,
        longitude: lon,
        coordinate_quality: nilai.coordinate_quality,
        alamat: nilai.alamat?.trim() || null,
        catatan_verifikasi: nilai.catatan_verifikasi?.trim() || null,
        // Sumbernya ikut ditulis ulang: titik yang sudah dibetulkan manusia
        // bukan lagi kandidat dari dataset geocode, dan membiarkan keterangan
        // lamanya membuat riwayatnya berbohong.
        coordinate_source: 'Diperiksa dan ditetapkan petugas',
        updated_at: new Date().toISOString(),
      })
    }

    keadaanKoordinat.sibuk = true
    gambar()
    try {
      if (!keadaan.demo) await perbarui('upt', { id: `eq.${u.id}` }, perubahan)
      Object.assign(u, perubahan)
      keadaanKoordinat.draf = null
      roti(ubahAngka ? 'Koordinat diperbarui dan ditandai diperiksa.'
        : 'Ditandai sudah diperiksa.', 'positif')

      // Yang sudah diperiksa hilang dari daftar bila saringannya menyala, jadi
      // unit berikutnya langsung dibuka. Tanpa ini, petugas harus kembali ke
      // daftar dan mencari sendiri setelah tiap unit — dan 530 kali menemukan
      // sendiri baris berikutnya adalah alasan pekerjaan ini tidak selesai.
      if (keadaanKoordinat.hanyaBelum) {
        const berikut = saring()[0]
        keadaanKoordinat.dipilih = berikut?.id || null
      }
    } catch (galat) {
      roti(pesanRamah(galat), 'kritis', 6000)
      console.error(galat)
    } finally {
      keadaanKoordinat.sibuk = false
      gambar()
    }
  }

  /* ---------------------------------------------------------------- penyimak */

  isi.addEventListener('click', async (ev) => {
    const pilih = ev.target.closest('[data-pilih]')?.dataset.pilih
    if (pilih) { keadaanKoordinat.dipilih = pilih; keadaanKoordinat.draf = null; gambar(); return }

    const osmPilih = ev.target.closest('[data-osm-pilih]')
    if (osmPilih) {
      const id = osmPilih.dataset.osmPilih
      if (osmPilih.checked) keadaanKoordinat.osm.pilih.add(id)
      else keadaanKoordinat.osm.pilih.delete(id)
      const tbl = isi.querySelector('[data-aksi="osm-terapkan"]')
      if (tbl) {
        tbl.disabled = !keadaanKoordinat.osm.pilih.size
        tbl.textContent = `Terapkan ${angka(keadaanKoordinat.osm.pilih.size)} titik`
      }
      return
    }

    const unitKini = keadaanKoordinat.unit.find((x) => x.id === keadaanKoordinat.dipilih)
    const aksiAwal = ev.target.closest('[data-aksi]')?.dataset.aksi
    if (aksiAwal === 'osm-mulai') { mulaiOsm(); return }
    if (aksiAwal === 'osm-terapkan') { terapkanOsm(); return }
    if (aksiAwal === 'citra-perbesar' || aksiAwal === 'citra-perkecil') {
      const c = keadaanKoordinat.citra
      c.z = Math.max(5, Math.min(19, c.z + (aksiAwal === 'citra-perbesar' ? 1 : -1)))
      gambar()
      return
    }
    if (aksiAwal === 'citra-lapis') {
      keadaanKoordinat.citra.lapis = keadaanKoordinat.citra.lapis === 'satelit' ? 'jalan' : 'satelit'
      gambar()
      return
    }
    if (aksiAwal === 'cari-osm' && unitKini) {
      const n = keadaanKoordinat.nominatim
      Object.assign(n, { id: unitKini.id, memuat: true, daftar: [], pesan: '' })
      gambar()
      try {
        n.daftar = await cariNominatim([unitKini.nama_upt, unitKini.kabupaten_kota].filter(Boolean).join(' '))
        if (!n.daftar.length) n.daftar = await cariNominatim(unitKini.nama_upt)
      } catch (galat) {
        n.pesan = galat?.name === 'TypeError'
          ? 'OpenStreetMap tidak terjangkau dari jaringan ini.' : (galat?.message || 'Pencarian gagal.')
      }
      n.memuat = false
      gambar()
      return
    }
    if (aksiAwal === 'pakai-calon' && unitKini) {
      const c = keadaanKoordinat.nominatim.daftar[Number(ev.target.closest('[data-i]').dataset.i)]
      if (c) {
        keadaanKoordinat.draf = { id: unitKini.id, lat: c.lat, lon: c.lon, asal: `OpenStreetMap: ${c.nama}` }
        keadaanKoordinat.citra.z = 17
        gambar()
      }
      return
    }

    // Menekan peta citra memindahkan titik ke tempat yang ditekan.
    const citra = ev.target.closest('[data-peran="peta-citra"]')
    if (citra && unitKini && bolehUbah && !ev.target.closest('button')) {
      const kotak = citra.getBoundingClientRect()
      const z = keadaanKoordinat.citra.z
      const d = keadaanKoordinat.draf?.id === unitKini.id ? keadaanKoordinat.draf : null
      const lat0 = d ? d.lat : Number(unitKini.latitude)
      const lon0 = d ? d.lon : Number(unitKini.longitude)
      const x = keX(lon0, z) + (ev.clientX - kotak.left - kotak.width / 2)
      const y = keY(lat0, z) + (ev.clientY - kotak.top - kotak.height / 2)
      keadaanKoordinat.draf = {
        id: unitKini.id,
        lat: Number(dariY(y, z).toFixed(6)),
        lon: Number(dariX(x, z).toFixed(6)),
        asal: 'citra satelit, ditunjuk petugas',
      }
      gambar()
      return
    }

    const u = keadaanKoordinat.unit.find((x) => x.id === keadaanKoordinat.dipilih)
    const aksi = ev.target.closest('[data-aksi]')?.dataset.aksi
    if (aksi === 'hanya-belum') {
      keadaanKoordinat.hanyaBelum = !keadaanKoordinat.hanyaBelum
      gambar()
    } else if (aksi === 'simpan-koordinat' && u) simpan(u, { ubahAngka: true })
    else if (aksi === 'tandai-benar' && u) simpan(u, { ubahAngka: false })
  })

  isi.addEventListener('change', (ev) => {
    const bidangSaring = ev.target.dataset.saring
    if (!bidangSaring) return
    keadaanKoordinat[bidangSaring] = ev.target.value
    gambar()
  })

  let jeda = null
  isi.addEventListener('input', (ev) => {
    if (ev.target.dataset.peran !== 'cari-unit') return
    const nilai = ev.target.value
    clearTimeout(jeda)
    jeda = setTimeout(() => {
      keadaanKoordinat.cari = nilai
      const daftar = isi.querySelector('.siklus-antrean ul')
      if (daftar) daftar.innerHTML = daftarUnit(saring())
    }, 180)
  })

  /* ------------------------------------------------------------------- muat */

  gambar()
  muat(keadaan)
    .then(() => {
      if (!keadaanKoordinat.dipilih) keadaanKoordinat.dipilih = saring()[0]?.id || null
      gambar()
    })
    .catch((galat) => {
      keadaanKoordinat.galat = pesanRamah(galat)
      gambar()
    })

  return {
    judul: 'Koordinat UPT',
    sub: keadaanKoordinat.unit.length
      ? `${angka(keadaanKoordinat.unit.length)} unit, satu per satu`
      : 'Memuat data induk unit…',
  }
}

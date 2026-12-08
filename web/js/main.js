/**
 * Titik masuk aplikasi.
 *
 * Bertanggung jawab atas tiga hal saja: sesi, kerangka layar, dan penunjuk
 * halaman. Isi tiap halaman hidup di berkas masing-masing di bawah js/pages/.
 */

import { KONFIG } from './lib/konfig.js'
import { muatSesi, profilSekarang, keluar, muatProfil, pesanRamah } from './lib/api.js'
import { menuUntuk, halamanAwal, labelPeran, adalahEksternal, adalahUnit, peranBaku, bolehBuka, PERAN } from './lib/peran.js'
import { lencana } from './lib/hitung.js'
import { ikon } from './lib/ikon.js'
import { amankan, tanggalPanjang, inisial } from './lib/format.js'
import { roti, tombolIkon } from './ui/komponen.js'
import { bukaDetailDaerah } from './ui/detail-daerah.js'
import { hidupkan, denganPeralihan, lupakanNilai } from './lib/gerak.js'
import { bukaPalet, paletTerbuka } from './ui/palet.js'
import { langkahNyala, padamkanNyala } from './ui/nyala.js'
import { pasangSorot, pitaMulai, pitaSelesai } from './ui/ambien.js'
import { pasangPengingatAlur } from './ui/pengingat-alur.js'
import { ruangPeran } from './lib/panduan.js'

/*
   Dua halaman diimpor tetap, dan hanya dua.

   Halaman masuk adalah layar pertama yang dilihat siapa pun yang belum punya
   sesi; menundanya berarti menunda satu-satunya hal yang bisa dikerjakan orang
   itu. Halaman "belum siap" adalah jaring pengaman penunjuk halaman — ia harus
   sudah ada justru pada saat pemuatan sedang gagal.
*/
import { halamanMasuk } from './pages/masuk.js'
import { halamanBelumSiap, halamanTanpaHak } from './pages/belum-siap.js'

const akar = document.getElementById('akar')

/** Keadaan aplikasi. Sengaja satu objek, bukan tersebar di banyak modul. */
export const keadaan = {
  profil: null,
  halaman: null,
  /** Berita yang dituju dari halaman lain, mis. tombol Telaah di Peringatan Dini. */
  fokus: null,
  /** Saringan titipan dari ubin dasbor. Diambil sekali oleh halaman tujuan. */
  saringMasuk: null,
  demo: KONFIG.mode === 'demo',
  berita: [],
  dalamLingkup: [],
  luarLingkup: 0,
  /** Benar bila arsip melewati batas pengaman penarikan dan tidak seluruhnya termuat. */
  terpotong: false,
  /**
   * Kalimat galat bila arsip berita gagal dimuat, atau null. Dibedakan dari
   * arsip yang memang kosong: sebelum 4 November 2026 keduanya tergambar sama
   * ("Belum ada berita yang masuk"), dan setiap kanwil yang kuerinya habis
   * waktu disuruh memeriksa penjadwal yang tidak pernah rusak.
   */
  galatMuat: null,
  hitungan: { peringatan: 0, telaah: 0, pemetaan: 0, negatif: 0, telaahWilayah: 0 },
}

/**
 * Penunjuk halaman: nama halaman → **pemuat** modulnya, bukan modulnya.
 *
 * Sampai 3 September 2026 daftar ini berisi impor tetap, dan akibatnya seluruh
 * 30 halaman beserta seluruh pustaka yang mereka pakai — taksonomi, mesin
 * pencocokan UPT, penyusun laporan, garis pantai peta — diunduh sebelum layar
 * masuk sempat digambar sekalipun. Yang diukur di penggelaran: 65 berkas,
 * lebih dari satu megabita, untuk menampilkan sebuah kotak nama pengguna.
 *
 * Di jaringan kantor yang lambat itu bukan angka di alat ukur, melainkan
 * belasan detik layar kosong pada pagi hari ketika seluruh petugas masuk
 * bersamaan.
 *
 * Bentuk `() => import(...)` dipilih, bukan `import()` yang langsung
 * dijalankan: yang kedua akan mengunduh seluruhnya saat berkas ini dibaca,
 * yaitu persis keadaan yang sedang diperbaiki. Peramban menyimpan modul yang
 * sudah diunduh, jadi memanggil pemuat yang sama dua kali tidak mengunduh dua
 * kali — tetapi `halamanTermuat` di bawah tetap diperlukan, sebab `gambar()`
 * berjalan serentak dan tidak boleh menunggu janji untuk halaman yang modulnya
 * sudah ada di tangan.
 *
 * Urutannya mengikuti urutan menu, bukan urutan penulisannya, supaya yang
 * mencari satu halaman menemukannya di tempat yang sama dengan tempatnya di
 * layar.
 */
const HALAMAN = {
  dasbor: () => import('./pages/dasbor.js').then((m) => m.halamanDasbor),
  briefing: () => import('./pages/briefing.js').then((m) => m.halamanBriefing),
  berita: () => import('./pages/berita.js').then((m) => m.halamanBerita),
  'berita-detail': () => import('./pages/berita-detail.js').then((m) => m.halamanBeritaDetail),
  peringatan: () => import('./pages/peringatan.js').then((m) => m.halamanPeringatan),
  negatif: () => import('./pages/kanal.js').then((m) => m.halamanKanalNegatif),
  positif: () => import('./pages/kanal.js').then((m) => m.halamanKanalPositif),
  laporan: () => import('./pages/laporan.js').then((m) => m.halamanLaporan),
  infografis: () => import('./pages/infografis.js').then((m) => m.halamanInfografis),
  integrasi: () => import('./pages/pengguna-data.js').then((m) => m.halamanPenggunaData),
  telaah: () => import('./pages/siklus-kasus.js').then((m) => m.halamanSiklusKasus),
  pemetaan: () => import('./pages/pemetaan.js').then((m) => m.halamanPemetaan),
  peta: () => import('./pages/peta.js').then((m) => m.halamanPeta),
  /* Satu fitur, lima alamat. `analisis` adalah butir menunya; keempat nama lama
     tetap hidup sebagai alamat tab-nya, supaya tautan tersimpan dan tombol di
     halaman lain mendarat di bagian yang tepat. Lihat pages/analisis.js. */
  analisis: () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  /* Tiga menu gabungan lain, dengan pola yang sama: alamat butir menunya
     sendiri, dan alamat lama tiap bagian yang kini menjadi tab
     (ui/bingkai-tab.js). */
  'siklus-kasus': () => import('./pages/siklus-kasus.js').then((m) => m.halamanSiklusKasus),
  'pemantauan-sistem': () => import('./pages/pemantauan-sistem.js').then((m) => m.halamanPemantauanSistem),
  'log-akses': () => import('./pages/pemantauan-sistem.js').then((m) => m.halamanPemantauanSistem),
  'deteksi-lonjakan': () => import('./pages/deteksi-lonjakan.js').then((m) => m.halamanDeteksiLonjakan),
  'situation-room': () => import('./pages/situation-room.js').then((m) => m.halamanSituationRoom),
  'pengguna-data': () => import('./pages/pengguna-data.js').then((m) => m.halamanPenggunaData),
  tren: () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  narasi: () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  jaringan: () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  'profil-media': () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  komando: () => import('./pages/analisis.js').then((m) => m.halamanAnalisis),
  ruang: () => import('./pages/ruang.js').then((m) => m.halamanRuang),
  cari: () => import('./pages/cari.js').then((m) => m.halamanCari),
  aturan: () => import('./pages/pemantauan-sistem.js').then((m) => m.halamanPemantauanSistem),
  kasus: () => import('./pages/siklus-kasus.js').then((m) => m.halamanSiklusKasus),
  lapangan: () => import('./pages/lapangan.js').then((m) => m.halamanLapangan),
  evaluasi: () => import('./pages/evaluasi.js').then((m) => m.halamanEvaluasi),
  keputusan: () => import('./pages/keputusan.js').then((m) => m.halamanKeputusan),
  tindak: () => import('./pages/tindak-lanjut.js').then((m) => m.halamanTindakLanjut),
  'tindak-lanjut': () => import('./pages/tindak-lanjut.js').then((m) => m.halamanTindakLanjut),
  klarifikasi: () => import('./pages/tindak-lanjut.js').then((m) => m.halamanTindakLanjut),
  disposisi: () => import('./pages/tindak-lanjut.js').then((m) => m.halamanTindakLanjut),
  'analisis-berita': () => import('./pages/analisis-berita.js').then((m) => m.halamanAnalisisBerita),
  // Tab Tindak Lanjut di dalam Analisis Berita — bingkai yang sama, alamat tab
  // sendiri supaya tautan tersimpan dan tombol mendarat di tab yang tepat.
  'analisis-tindak': () => import('./pages/analisis-berita.js').then((m) => m.halamanAnalisisBerita),
  koordinat: () => import('./pages/pengguna-data.js').then((m) => m.halamanPenggunaData),
  audit: () => import('./pages/pengguna-data.js').then((m) => m.halamanPenggunaData),
  kesehatan: () => import('./pages/pemantauan-sistem.js').then((m) => m.halamanPemantauanSistem),
  panduan: () => import('./pages/panduan.js').then((m) => m.halamanPanduan),
  profil: () => import('./pages/profil.js').then((m) => m.halamanProfil),
  input: () => import('./pages/input.js').then((m) => m.halamanInput),
  'lapor-langsung': () => import('./pages/lapor-langsung.js').then((m) => m.halamanLaporLangsung),
  sinkronisasi: () => import('./pages/sinkronisasi.js').then((m) => m.halamanSinkronisasi),
  pengguna: () => import('./pages/pengguna-data.js').then((m) => m.halamanPenggunaData),
  'kanwil-dasbor': () => import('./pages/kanwil.js').then((m) => m.halamanKanwilDasbor),
  'upt-dasbor': () => import('./pages/kanwil.js').then((m) => m.halamanUptDasbor),
  'wilayah-telaah': () => import('./pages/wilayah-telaah.js').then((m) => m.halamanWilayahTelaah),
  'wilayah-berita': () => import('./pages/kanwil.js').then((m) => m.halamanWilayahBerita),
  'wilayah-unit': () => import('./pages/wilayah-unit.js').then((m) => m.halamanWilayahUnit),
  /* Nama lama halaman berita daerah. Petugas yang menyimpan tautannya di
     peramban tidak perlu tahu halamannya berganti nama. */
  'kanwil-riwayat': () => import('./pages/kanwil.js').then((m) => m.halamanWilayahBerita),
}

/** Modul halaman yang sudah ada di memori: nama halaman → fungsi pembangunnya. */
const halamanTermuat = new Map()

/** Unduhan yang sedang berjalan, supaya satu halaman tidak diminta dua kali. */
const halamanBerjalan = new Map()

/**
 * Mengunduh modul sebuah halaman, sekali saja.
 *
 * Kegagalan sengaja dibiarkan naik ke pemanggil, bukan ditelan dan diganti
 * `null`: pemanggilnya perlu membedakan "halaman ini tidak ada dalam daftar"
 * dari "halaman ini ada tetapi jaringannya putus", dan hanya yang kedua yang
 * pantas menawarkan tombol coba lagi. Halaman yang gagal tidak dicatat sebagai
 * termuat, sehingga percobaan berikutnya benar-benar mengunduh ulang.
 */
function muatHalaman(id) {
  if (halamanTermuat.has(id)) return Promise.resolve(halamanTermuat.get(id))
  if (halamanBerjalan.has(id)) return halamanBerjalan.get(id)

  const pemuat = HALAMAN[id]
  if (!pemuat) return Promise.resolve(null)

  const janji = pemuat()
    .then((bangun) => {
      halamanBerjalan.delete(id)
      halamanTermuat.set(id, bangun)
      return bangun
    })
    .catch((galat) => {
      halamanBerjalan.delete(id)
      throw galat
    })

  halamanBerjalan.set(id, janji)
  return janji
}

/**
 * Mengunduh modul sebuah halaman lebih awal, tanpa menampilkan apa pun.
 *
 * Dipanggil ketika tetikus menyentuh butir menu atau butir itu menerima fokus
 * papan tik. Jeda antara "berniat menekan" dan "menekan" biasanya beberapa
 * ratus milidetik, dan itu cukup untuk mengunduh satu berkas — sehingga
 * pemuatan malas tidak berarti tunggu setiap kali berpindah halaman.
 *
 * Kegagalannya diabaikan dengan sengaja: ini tebakan, bukan permintaan. Kalau
 * unduhannya gagal, yang menanggung akibatnya adalah penekanan sungguhan
 * nanti, yang punya layar galatnya sendiri.
 */
function siapkanHalaman(id) {
  if (!id || halamanTermuat.has(id) || halamanBerjalan.has(id)) return
  muatHalaman(id).catch(() => { /* sekadar tebakan; diamkan */ })
}

/**
 * Halaman yang menampilkan satu objek, sehingga pengenalnya ikut di alamat.
 *
 * Bentuk alamatnya `#halaman/pengenal`. Daftar ini yang menentukan halaman
 * mana yang memakai bentuk itu — bukan tebakan atas ada tidaknya garis miring,
 * yang akan salah pada hari pertama sebuah pengenal memuat garis miring.
 */
const HALAMAN_BEROBJEK = new Set(['berita-detail'])

/**
 * Memisahkan alamat menjadi halaman dan pengenal.
 *
 * `decodeURIComponent` dibungkus try: alamat yang diketik tangan bisa memuat
 * persen yang bukan penyandian, dan galat di sini akan menggagalkan seluruh
 * pemuatan halaman — bukan hanya pengenalnya.
 */
function bacaAlamat(hash) {
  const bersih = String(hash || '').replace(/^#/, '')
  const pisah = bersih.indexOf('/')
  if (pisah < 0) return { halaman: bersih, fokus: null }

  const halaman = bersih.slice(0, pisah)
  const sisa = bersih.slice(pisah + 1)
  let fokus = sisa
  try { fokus = decodeURIComponent(sisa) } catch { /* pakai apa adanya */ }
  return { halaman, fokus: fokus || null }
}

/* ------------------------------------------------------------------- tema */

const KUNCI_TEMA = 'transsiberpas.tema'

/** Nama penanda dari masa sistem ini bernama Cyber-Intelpas. */
const KUNCI_TEMA_LAMA = 'cyberintelpas.tema'

function temaTersimpan() {
  // Parameter alamat menang atas pilihan tersimpan. Berguna untuk menyematkan
  // tautan bertema tetap, dan untuk memeriksa kedua tampilan saat pengembangan.
  const dariAlamat = new URLSearchParams(location.search).get('tema')
  if (dariAlamat === 'gelap' || dariAlamat === 'terang') return dariAlamat
  try {
    // Pilihan yang tersimpan di bawah nama lama dipindahkan sekali. Tanpa ini,
    // setiap petugas yang memilih tampilan terang kembali ke tampilan gelap
    // pada penggelaran nama baru, tanpa pernah menyentuh tombolnya.
    const lama = localStorage.getItem(KUNCI_TEMA_LAMA)
    if (lama !== null && localStorage.getItem(KUNCI_TEMA) === null) {
      localStorage.setItem(KUNCI_TEMA, lama)
      localStorage.removeItem(KUNCI_TEMA_LAMA)
    }
    return localStorage.getItem(KUNCI_TEMA) || ''
  } catch { return '' }
}

function pasangTema(nilai) {
  document.documentElement.dataset.tema = nilai
  try { localStorage.setItem(KUNCI_TEMA, nilai) } catch { /* penyimpanan bisa ditolak */ }
}

function putarTema() {
  const sekarang = document.documentElement.dataset.tema
  // Tiga keadaan: ikut sistem → terang → gelap → ikut sistem.
  const berikut = sekarang === '' ? 'terang' : sekarang === 'terang' ? 'gelap' : ''
  pasangTema(berikut)
  roti(
    berikut === '' ? 'Tampilan mengikuti pengaturan perangkat.'
      : berikut === 'terang' ? 'Tampilan terang.' : 'Tampilan gelap.',
    'aksen', 2200,
  )
  gambar()
}

/* --------------------------------------------------------------- kerangka */

/**
 * Isi menu samping.
 *
 * Dipisahkan dari kerangka supaya lencana bisa digambar ulang sendirian.
 * Sesudah analis memutuskan satu berita di Antrean Telaah, angka pada lencana
 * sudah tidak benar lagi; menggambar ulang seluruh layar untuk memperbaiki satu
 * angka akan membuang formulir yang sedang diisi.
 */
/**
 * Butir menu yang harus tetap tersorot ketika halaman anaknya terbuka.
 *
 * Halaman detail berita tidak punya butir menunya sendiri — dan memang tidak
 * boleh punya. Tetapi tanpa pemetaan ini, membuka satu berita membuat SELURUH
 * menu kehilangan penanda halaman aktif, dan pembacanya kehilangan tahu ia
 * sedang berada di cabang yang mana.
 */
const INDUK_HALAMAN = {
  'berita-detail': 'berita',
  // Tab di dalam menu gabungan menyalakan butir menu fitur itu.
  tren: 'analisis',
  narasi: 'analisis',
  jaringan: 'analisis',
  'profil-media': 'analisis',
  komando: 'analisis',
  // Tab Tindak Lanjut menyalakan butir menu Analisis Berita.
  'analisis-tindak': 'analisis-berita',
  telaah: 'siklus-kasus',
  kasus: 'siklus-kasus',
  aturan: 'pemantauan-sistem',
  kesehatan: 'pemantauan-sistem',
  'log-akses': 'pemantauan-sistem',
  'situation-room': 'deteksi-lonjakan',
  pengguna: 'pengguna-data',
  koordinat: 'pengguna-data',
  integrasi: 'pengguna-data',
  audit: 'pengguna-data',
  tindak: 'tindak-lanjut',
  klarifikasi: 'tindak-lanjut',
  disposisi: 'tindak-lanjut',
}

function daftarMenu(peran) {
  const menu = menuUntuk(peran)
  /* Induk dipakai hanya bila butirnya memang ada di menu peran ini. Alamat
     `pengguna` adalah tab Pengguna & Data Induk di ruang pusat, tetapi butir
     menunya sendiri — Pengguna Wilayah — di ruang wilayah. */
  const ada = new Set(menu.flatMap((g) => g.butir.map((b) => b.id)))
  const induk = INDUK_HALAMAN[keadaan.halaman]
  const aktif = induk && ada.has(induk) ? induk : keadaan.halaman
  return menu.map((g) => `
    <div class="nav-grup">
      <div class="nav-judul">${amankan(g.grup)}</div>
      ${g.butir.map((b) => {
        // `lencanaUntuk`: angka hanya tampil bagi yang berhak membuka halaman
        // asal angka itu — dipakai butir gabungan yang lencananya milik satu tab.
        const berhak = !b.lencanaUntuk || bolehBuka(peran, b.lencanaUntuk)
        const jumlah = b.lencana && berhak ? keadaan.hitungan[b.lencana] : 0
        return `<button class="nav-butir" data-halaman="${b.id}"
          ${b.id === aktif ? 'aria-current="page"' : ''}>
          ${ikon(b.ikon)}<span>${amankan(b.label)}</span>
          ${jumlah > 0 ? `<span class="lencana" data-lencana="${b.lencana}">${jumlah > 99 ? '99+' : jumlah}</span>` : ''}
        </button>`
      }).join('')}
    </div>`).join('')
}

function kerangka() {
  const peran = keadaan.profil.role
  const eksternal = adalahEksternal(peran)
  const unit = adalahUnit(peran)
  const info = PERAN[peranBaku(peran)] || {}

  return `
  <a class="lompat" href="#isi">Lompat ke isi halaman</a>
  <!--
     Ruang wilayah diberi penanda pada kerangkanya, bukan hanya menu yang
     berbeda. Warna aksen dan kop yang berlainan membuat siapa pun tahu sedang
     berada di ruang yang mana tanpa perlu membaca satu kata pun — dan petugas
     pusat yang tidak sengaja masuk dengan akun wilayah langsung menyadarinya.
  -->
  <div class="cangkang"${unit ? ' data-ruang="unit"' : eksternal ? ' data-ruang="wilayah"' : ''}>
    <div class="tirai-menu" data-aksi="tutup-menu" aria-hidden="true"></div>
    <aside class="samping" id="samping">
      <div class="merek">
        ${/* Lencana sistem, bukan dua huruf.

              Ukurannya kecil — 32 piksel — dan lencana bundar berdetail pada
              ukuran itu memang tidak terbaca kata per kata. Yang dikenali
              pemakai pada ukuran itu bukan tulisannya melainkan siluet dan
              warnanya, dan itu cukup: kop ini menandai ruang, tidak
              menjelaskannya. Yang menjelaskan ada di halaman masuk, tempat
              lencana yang sama tampil cukup besar untuk dibaca. */''}
        <img class="merek-lambang" src="${amankan(KONFIG.lencana.sistem)}"
             alt="${amankan(KONFIG.nama)}" width="32" height="32" decoding="async">
        <div class="merek-teks">
          <div class="merek-nama">${amankan(KONFIG.nama)}</div>
          ${/* Disingkat, bukan diperpanjang. Keterangan yang terpotong di
                tengah kata menyampaikan lebih sedikit daripada singkatan yang
                utuh — dan "UPT" memang sebutan sehari-hari pemakainya. */''}
          <div class="merek-sub">${amankan(unit ? 'Portal UPT'
            : eksternal ? 'Portal Kantor Wilayah'
            : `${KONFIG.instansiSingkat} · Ditjen PAS`)}</div>
        </div>
      </div>

      <nav class="nav" aria-label="Navigasi utama">${daftarMenu(peran)}</nav>

      <div class="kaki-samping">
        <button class="kaki-profil" data-halaman="profil" title="Profil dan kata sandi saya">
          <span class="avatar">${amankan(inisial(keadaan.profil.full_name))}</span>
          <span style="min-width:0;flex:1;text-align:left">
            <span class="kaki-nama potong">${amankan(keadaan.profil.full_name)}</span>
            <span class="kaki-peran potong">${amankan(info.ringkas || labelPeran(peran))}</span>
          </span>
        </button>
        ${tombolIkon({ ikon: 'keluar', aksi: 'keluar', judul: 'Keluar dari sesi', kecil: true })}
      </div>
    </aside>

    <div class="kolom-utama">
      <header class="bilah">
        <button class="tbl ikon samar hanya-sempit" data-aksi="menu"
          aria-label="Buka menu navigasi" aria-expanded="false"
          aria-controls="samping">${ikon('menu')}</button>
        <div>
          ${/* <h1>, bukan <div>.

                Sebelum 3 September 2026 tidak ada satu pun judul tingkat satu di
                seluruh aplikasi: nama halaman tinggal di sebuah <div>, dan
                susunan judulnya karena itu selalu mulai dari <h2>. Bagi yang
                menjelajah dengan pembaca layar, cara tercepat mengetahui "saya
                sedang di halaman apa" adalah melompat ke judul pertama — dan
                lompatan itu mendarat di "Siklus intelijen", bukan di "Dasbor
                Eksekutif".

                Rupanya tidak berubah: .bilah-judul sudah menetapkan ukuran dan
                ketebalannya sendiri, dan margin bawaan <h1> dimatikan di CSS. */''}
          <h1 class="bilah-judul" id="bilah-judul"></h1>
          <div class="bilah-sub" id="bilah-sub"></div>
        </div>
        <div class="bilah-kanan">
          ${keadaan.demo ? '<span class="keping" data-nada="sedang">Mode peragaan</span>' : ''}
          <button class="cari-pemicu" data-aksi="cari" aria-label="Cari halaman, unit, atau berita">
            ${ikon('cari')}<span>Cari…</span><kbd>Ctrl K</kbd>
          </button>
          ${tombolIkon({ ikon: 'segar', aksi: 'muat-ulang', judul: 'Muat ulang data' })}
          ${tombolIkon({ ikon: document.documentElement.dataset.tema === 'gelap' ? 'terang' : 'gelap', aksi: 'tema', judul: 'Ganti tampilan terang atau gelap' })}
        </div>
      </header>

      <main class="isi" id="isi" tabindex="-1"></main>
    </div>
  </div>`
}

/* ------------------------------------------------------- fokus yang bertahan */

/**
 * Mengingat bidang yang sedang diisi, lalu mengembalikannya sesudah layar
 * digambar ulang.
 *
 * Keluhan yang melahirkan bagian ini: mengetik di kotak cari Pusat Data Berita
 * hanya bisa sejauh satu kata. Kotak carinya memanggil `gambar-ulang` sesudah
 * jeda 160 milidetik, `gambar()` membuang seluruh isi layar dan membuatnya
 * lagi — termasuk kotak carinya sendiri — dan kotak yang baru tidak mewarisi
 * apa pun dari yang lama. Fokusnya jatuh ke <body>, huruf berikutnya tidak
 * sampai ke mana-mana, dan yang mengalaminya menyimpulkan papan tiknya rusak.
 *
 * Diperbaiki di sini, bukan di tiap halaman, karena tiga alasan: halamannya
 * ada delapan dan bertambah; perbaikan per halaman menuntut tiap halaman baru
 * mengingatnya; dan yang menyebabkannya memang `gambar()`, bukan halamannya.
 *
 * Yang diingat bukan simpulnya melainkan penandanya — `data-peran`,
 * `data-bidang`, `data-saring`, atau `id`. Simpul lamanya sudah dibuang saat
 * pengembalian dilakukan, jadi menyimpan rujukannya tidak berguna.
 */
function ingatFokus() {
  const el = document.activeElement
  if (!el || el === document.body) return null
  if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return null

  const penanda = el.dataset.peran ? `[data-peran="${el.dataset.peran}"]`
    : el.dataset.bidang ? `[data-bidang="${el.dataset.bidang}"]`
      : el.dataset.saring ? `[data-saring="${el.dataset.saring}"]`
        : el.id ? `#${el.id}`
          : null
  if (!penanda) return null

  // Letak kursor hanya ada pada bidang teks. Menanyakannya pada <select> atau
  // pada input bertipe date melempar galat di sebagian peramban.
  let awal = null
  let akhir = null
  try {
    awal = el.selectionStart
    akhir = el.selectionEnd
  } catch { /* jenis bidang ini tidak punya letak kursor */ }

  return { penanda, awal, akhir }
}

function kembalikanFokus(ingatan) {
  if (!ingatan) return
  const el = document.querySelector(ingatan.penanda)
  if (!el) return
  el.focus({ preventScroll: true })
  if (ingatan.awal == null) return
  try {
    el.setSelectionRange(ingatan.awal, ingatan.akhir)
  } catch { /* jenis bidang ini tidak menerima letak kursor */ }
}

/* ---------------------------------------------------------------- gambar */

/** Kerangka abu-abu selama modul sebuah halaman masih diunduh. */
function rangkaHalaman() {
  return `<div class="rangka-halaman" aria-hidden="true">
    <div class="rangka" style="height:20px;width:38%"></div>
    <div class="rangka" style="height:13px;width:62%"></div>
    <div class="rangka-ubin">
      <div class="rangka" style="height:88px"></div>
      <div class="rangka" style="height:88px"></div>
      <div class="rangka" style="height:88px"></div>
      <div class="rangka" style="height:88px"></div>
    </div>
    <div class="rangka" style="height:220px"></div>
  </div>`
}

/**
 * Menjalankan pembangun halaman dan memasang judul, gerak, serta fokusnya.
 *
 * Dipisahkan dari `gambar()` karena kini ada dua jalan menuju ke sini — yang
 * langsung, dan yang lewat unduhan modul — dan dua jalan yang menyalin isi
 * yang sama akan berpisah pada perubahan berikutnya.
 */
/**
 * Membuang janji yang tidak bisa ditepati halaman tujuannya.
 *
 * Dijalankan sekali sesudah setiap halaman selesai digambar, dan justru itulah
 * intinya. Sebelum ini setiap halaman harus mengingat sendiri untuk menyaring
 * tombolnya — dan sebagian besar tidak: Dasbor Eksekutif menawarkan tujuh
 * tombol menuju halaman yang sebagian perannya tidak berhak membukanya,
 * Executive Brief empat, Tren dua. Ketiganya bahkan tidak mengimpor
 * `punyaIzin`, sehingga tidak ada satu baris pun di sana yang bisa dibaca
 * sebagai "di sini seharusnya ada saringan".
 *
 * Menaruhnya di sini, bukan di tiap halaman, adalah pilihan yang sama dengan
 * pilihan `hidupkan()` beberapa baris di bawah: yang harus diingat di tiga
 * puluh satu tempat cepat atau lambat terlupa di salah satunya, dan yang
 * terlupa itu tidak akan terlihat rusak — tombolnya tetap tampil, tetap bisa
 * ditekan, dan hanya menyesatkan penekannya.
 *
 * Dua perlakuan, sebab dua jenis kerugian:
 *
 *   Ubin angka kehilangan sifat tekannya, bukan angkanya. Angka pada ubin
 *   tetap kabar yang sah bagi pembacanya; yang tidak sah hanyalah janji bahwa
 *   ia bisa dibuka. Ubin yang dihapus akan meninggalkan lubang di kisi empat
 *   kolom, dan pembacanya akan menghitung ada yang hilang.
 *
 *   Tombol navigasi biasa dibuang seluruhnya, mengikuti kalimat yang sudah
 *   lama tertulis di lib/peran.js: jangan menampilkan tombol yang, kalau
 *   ditekan, hanya akan berujung penolakan.
 *
 * Menu samping sengaja tidak ikut disapu. Ia dibangun dari `menuUntuk()` yang
 * sudah menyaring menurut izin, dan menyapunya dua kali hanya menyembunyikan
 * kekeliruan seandainya saringan pertama rusak.
 */
function saringTombolTakBerhak(akar_) {
  const peran = keadaan.profil?.role
  if (!peran) return

  for (const el of akar_.querySelectorAll('[data-halaman]')) {
    if (bolehBuka(peran, el.dataset.halaman)) continue

    if (!el.classList.contains('ubin')) { el.remove(); continue }

    /* Ubin diturunkan menjadi ubin biasa — persis bentuk yang dihasilkan
       `ubin()` ketika ia dipanggil tanpa halaman tujuan. Elemennya ditukar,
       bukan sekadar dilucuti atributnya: sebuah <button> tanpa tujuan tetap
       menerima fokus papan tik dan tetap diumumkan pembaca layar sebagai
       tombol, sehingga yang menjelajah dengan Tab tetap disesatkan. */
    const diam = document.createElement('div')
    diam.className = [...el.classList].filter((k) => k !== 'ubin-tekan').join(' ')
    if (el.dataset.nada) diam.dataset.nada = el.dataset.nada
    diam.innerHTML = el.innerHTML
    /* Panah penunjuk ikut hilang. Ia adalah satu-satunya isyarat rupa bahwa
       ubin ini bisa dibuka, dan membiarkannya berarti mengganti tombol yang
       menyesatkan dengan gambar yang menyesatkan. */
    diam.querySelector('.ubin-kaki svg:last-child')?.remove()
    el.replaceWith(diam)
  }
}

/**
 * Pengamat yang menyapu isi yang datang terlambat.
 *
 * Menyapu sekali sesudah `bangun()` selesai ternyata tidak cukup, dan ini
 * ketahuan hanya dengan membukanya di peramban — tidak ada pemeriksa statis
 * yang bisa melihatnya.
 *
 * Sebagian kartu diisi setelah datanya tiba, bukan saat halaman digambar.
 * Kartu "Siklus intelijen" di Dasbor Eksekutif adalah salah satunya: ia
 * menarik empat tabel lebih dulu, lalu mengisi wadahnya sendiri beberapa ratus
 * milidetik kemudian. Pada saat penyapu berjalan, wadah itu masih berisi
 * rangka abu-abu — dan keempat ubinnya, yang menuju Kasus, Verifikasi
 * Lapangan, Keputusan, dan Tindak Lanjut, lolos utuh kepada peran yang tidak
 * berhak atas satu pun di antaranya.
 *
 * Pengamat ini menutup celah itu untuk SELURUH halaman yang mengisi dirinya
 * belakangan, termasuk halaman yang belum ditulis hari ini. Alternatifnya —
 * meminta setiap pengisi terlambat memanggil penyapunya sendiri — adalah
 * kembali ke keadaan yang sedang diperbaiki: sesuatu yang harus diingat di
 * banyak tempat, dan karena itu terlupa di salah satunya.
 *
 * Tidak ada bahaya berputar. Ubin yang sudah disapu kehilangan `data-halaman`,
 * sehingga sapuan yang dipicu oleh sapuan sebelumnya tidak menemukan apa pun.
 */
let pengamatTombol = null

function amatiTombol(isi) {
  pengamatTombol?.disconnect()
  pengamatTombol = new MutationObserver((perubahan) => {
    for (const p of perubahan) {
      for (const simpul of p.addedNodes) {
        if (simpul.nodeType !== 1) continue
        if (simpul.matches?.('[data-halaman]')) saringTombolTakBerhak(simpul.parentNode || isi)
        else if (simpul.querySelector?.('[data-halaman]')) saringTombolTakBerhak(simpul)
      }
    }
  })
  pengamatTombol.observe(isi, { childList: true, subtree: true })
}

function gambarIsi(bangun, isi, ingatan) {
  try {
    const hasil = bangun({ keadaan, isi })
    document.getElementById('bilah-judul').textContent = hasil?.judul || KONFIG.nama
    document.getElementById('bilah-sub').textContent = hasil?.sub || tanggalPanjang(new Date())
    // Pengingat alur dipasang di sini, sesudah halaman mana pun, dan SEBELUM
    // penyaring tombol — tombol "Berikutnya" menuju halaman yang belum tentu
    // boleh dibuka peran ini, dan penyaring itulah yang memutuskannya.
    const peran = keadaan.profil?.role
    pasangPengingatAlur(isi, keadaan.halaman, ruangPeran(adalahUnit(peran), adalahEksternal(peran)))
    pasangPitaGalatMuat(isi)
    pasangPitaSandiAwal(isi)
    saringTombolTakBerhak(isi)
    amatiTombol(isi)
    // Gerak dipasang setelah isinya jadi, bukan sebelumnya. Kalau dipasang di
    // dalam tiap halaman, cepat atau lambat ada halaman yang lupa memasangnya.
    hidupkan(isi, { ruang: keadaan.halaman || 'umum' })
    kembalikanFokus(ingatan)
  } catch (galat) {
    isi.innerHTML = `<div class="pesan" data-nada="kritis">${ikon('peringatan')}
      <div><b>Halaman gagal ditampilkan.</b><br>${amankan(galat.message)}</div></div>`
    console.error(galat)
  }
}

/**
 * Pita galat muat, di puncak SETIAP halaman selama arsip berita gagal ditarik.
 *
 * Hampir semua halaman membaca `keadaan.berita`, dan masing-masing punya
 * kalimat kosongnya sendiri — "belum ada berita", "tidak ada yang menunggu",
 * angka nol di ubin. Tanpa pita ini, satu kueri yang habis waktu terbaca di
 * sepuluh halaman sebagai sepuluh wilayah yang sunyi. Dasbor punya kartunya
 * sendiri yang lebih lengkap, jadi pita tidak dipasang dua kali di sana.
 */
function pasangPitaGalatMuat(isi) {
  if (!keadaan.galatMuat || keadaan.halaman === 'dasbor') return
  const pita = document.createElement('div')
  pita.className = 'pesan'
  pita.dataset.nada = 'kritis'
  pita.style.marginBottom = '14px'
  pita.innerHTML = `${ikon('peringatan')}<div><b>Berita belum berhasil dimuat.</b>
    ${amankan(keadaan.galatMuat)} Angka dan daftar di halaman ini belum mencerminkan keadaan sebenarnya.
    <button class="tbl kecil" data-aksi="muat-ulang" style="margin-left:8px">Muat ulang</button></div>`
  isi.prepend(pita)
}

/** Benar selama akun yang masuk masih memakai sandi awal. Lihat gambar(). */
function wajibGantiSandi() {
  return keadaan.profil?.must_change_password === true && !keadaan.demo
}

/**
 * Pengingat ganti sandi awal — hanya mengingatkan, tidak menghalangi.
 *
 * Tidak dipasang di halaman Profil sendiri: di sana sudah ada pesan yang
 * sama, tepat di atas borang sandinya.
 */
function pasangPitaSandiAwal(isi) {
  if (!wajibGantiSandi() || keadaan.halaman === 'profil') return
  const pita = document.createElement('div')
  pita.className = 'pesan'
  pita.dataset.nada = 'sedang'
  pita.style.marginBottom = '14px'
  pita.innerHTML = `${ikon('peringatan')}<div><b>Akun ini masih memakai kata sandi awal.</b>
    Sebaiknya segera diganti agar akun tidak bisa dipakai orang lain.
    <button class="tbl kecil" data-halaman="profil" style="margin-left:8px">Ganti sekarang</button></div>`
  isi.prepend(pita)
}

export function gambar() {
  if (!keadaan.profil) {
    akar.innerHTML = ''
    akar.appendChild(halamanMasuk({ onMasuk: (profil) => mulaiSesi(profil, { baruMasuk: true }) }))
    return
  }

  const ingatan = ingatFokus()

  /*
     Akun bersandi awal TIDAK lagi dikunci di halaman Profil.

     2–9 November 2026 akun yang masih ditandai `must_change_password`
     dipaksa tinggal di Profil, dan setiap klik menu dilempar balik ke sana.
     Di atas kertas itu pengaman; di lapangan 51 akun terkunci, sebab penanda
     itu tidak bisa dihapus (policy app_users_update_self rekursif, diperbaiki
     migrasi 20261109030000) — petugas yang sudah patuh mengganti sandi tetap
     tidak bisa membuka apa pun. Atas arahan pemilik sistem, semua akun kini
     langsung bekerja dari dasbornya. Pengingat ganti sandi tetap tampil
     sebagai pita di puncak setiap halaman (pasangPitaSandiAwal), sampai
     penandanya terhapus.
  */

  akar.innerHTML = kerangka()
  const isi = document.getElementById('isi')
  const id = keadaan.halaman

  /*
     Tiga keadaan, dan hanya yang ketiga yang menunggu.

     Halaman yang tidak dikenal — alamat yang salah ketik, atau menu yang belum
     dibuat — langsung mendapat halaman "belum siap"; halaman yang modulnya
     sudah pernah diunduh digambar seketika, persis seperti sebelum pemuatan
     malas ada. Yang menunggu hanyalah kunjungan pertama ke sebuah halaman.
  */
  /*
     Penjaga rute.

     Sampai 4 September 2026 penunjuk halaman menggambar apa pun yang namanya
     terdaftar, tanpa sekali pun bertanya siapa yang sedang masuk. Menu memang
     tidak menampilkan butirnya — tetapi menu bukan pengaman: alamat bisa
     diketik, disalin dari rekan yang perannya lain, dan tersimpan di penanda
     peramban sejak sebelum perannya diubah.

     Akibatnya bukan kebocoran data — RLS tetap menahan barisnya — melainkan
     sesuatu yang lebih sulit disadari. Penelaah unit yang membuka `#dasbor`
     mendapat Dasbor Eksekutif nasional yang terisi HANYA oleh baris unitnya
     sendiri, lengkap dengan judul "Dasbor Eksekutif" dan setiap angka nasional
     di dalamnya. Layarnya benar menurut peladen, dan berbohong menurut
     pembacanya: ia akan menyimpulkan seluruh Indonesia hanya punya berita
     sebanyak unitnya.

     Diletakkan sebelum pencarian modul, bukan sesudahnya, supaya halaman yang
     bukan haknya tidak ikut diunduh sekalipun.
  */
  if (HALAMAN[id] && !bolehBuka(keadaan.profil.role, id)) {
    gambarIsi(halamanTanpaHak, isi, ingatan)
    return
  }

  const bangun = HALAMAN[id] ? halamanTermuat.get(id) : halamanBelumSiap
  if (bangun) { gambarIsi(bangun, isi, ingatan); return }

  isi.innerHTML = rangkaHalaman()
  document.getElementById('bilah-judul').textContent = KONFIG.nama
  document.getElementById('bilah-sub').textContent = 'Memuat halaman…'

  /*
     Pita muat dinyalakan DI SINI, bukan di dalam muatHalaman().

     Fungsi itu juga dipanggil siapkanHalaman() ketika tetikus sekadar
     menyentuh butir menu, dan garis yang berkelap-kelip di puncak layar
     setiap kali kursor melintasi menu adalah gangguan yang tidak menjawab
     pertanyaan siapa pun. Yang ditandai pita ini hanya satu keadaan:
     ada orang yang sedang menunggu layar kosong terisi.
  */
  pitaMulai()
  muatHalaman(id).finally(pitaSelesai).then(() => {
    // Petugas yang tidak sabar sudah menekan menu lain sementara ini berjalan.
    // Menggambar hasil unduhan ini sekarang akan melemparkannya kembali ke
    // halaman yang sudah ia tinggalkan.
    if (keadaan.halaman === id) gambar()
  }).catch((galat) => {
    if (keadaan.halaman !== id) return
    console.error(galat)
    document.getElementById('bilah-sub').textContent = 'Halaman gagal dimuat'
    isi.innerHTML = `<div class="pesan" data-nada="kritis">${ikon('peringatan')}
      <div>
        <b>Halaman ini gagal diunduh.</b><br>
        Sambungan ke peladen terputus di tengah jalan. Data yang sudah tampil di
        layar lain tidak terpengaruh.
        <div style="margin-top:10px">
          <button class="tbl kecil" data-aksi="ulangi-halaman">Coba lagi</button>
        </div>
      </div>
    </div>`
  })
}

/* -------------------------------------------------------------- navigasi */

/**
 * Berpindah halaman, dengan atau tanpa berita yang dituju.
 *
 * Penanda `fokus` dipakai tombol "Telaah" di Peringatan Dini. Tanpa itu,
 * antrean telaah selalu menyusun urutannya sendiri dan berita yang barusan
 * dibaca pimpinan akan tenggelam entah di nomor berapa — tombolnya secara
 * teknis bekerja, tetapi tidak membawa siapa pun ke tempat yang dimaksud.
 */
export function keHalaman(id, opsi = {}) {
  keadaan.halaman = id
  keadaan.fokus = opsi.fokus || null
  /*
     Saringan titipan. Halaman tujuan mengambilnya sekali lalu mengosongkannya
     sendiri — kalau dibiarkan, saringan itu akan dipasang ulang setiap kali
     halaman digambar ulang, dan petugas yang membersihkan saringannya akan
     melihatnya kembali dengan sendirinya.
  */
  keadaan.saringMasuk = opsi.saring || null

  /*
     Halaman yang menampilkan satu objek menaruh pengenalnya di alamat.

     Tanpa itu, `keadaan.fokus` hanya hidup di memori: memuat ulang halaman
     detail berita akan mendarat di layar "berita tidak ditemukan", dan tautan
     yang disalin ke petugas lain akan membuka halaman kosong baginya. Kedua
     hal itu justru paling sering terjadi pada halaman yang paling layak
     dibagikan.
  */
  history.replaceState(null, '', `#${HALAMAN_BEROBJEK.has(id) && keadaan.fokus
    ? `${id}/${encodeURIComponent(keadaan.fokus)}` : id}`)
  // Peralihan membuat perpindahan halaman terbaca sebagai satu gerakan, bukan
  // sebagai layar yang berkedip. Pada peramban yang belum mendukungnya,
  // halaman berganti seperti biasa.
  denganPeralihan(() => gambar())
  document.getElementById('isi')?.focus({ preventScroll: true })
  window.scrollTo({ top: 0 })
}

/* ---------------------------------------------------------- menu sempit */
/*
   Di layar sempit, tepi kiri berubah menjadi laci yang menutupi isi halaman.
   Laci semacam itu menuntut tiga hal yang mudah terlupa, dan ketiganya pernah
   tidak ada di sini: tombol pembukanya harus benar-benar terlihat, ia harus
   bisa ditutup tanpa menekan tombol yang sama, dan tombol Esc harus bekerja
   — sebab laci yang menutupi seluruh layar tanpa jalan keluar yang jelas
   adalah jebakan, bukan navigasi.
*/

function menuTerbuka() {
  return document.getElementById('samping')?.classList.contains('buka') || false
}

function bukaMenu() {
  const samping = document.getElementById('samping')
  if (!samping) return
  samping.classList.add('buka')
  document.querySelector('[data-aksi="menu"]')?.setAttribute('aria-expanded', 'true')
  document.body.classList.add('menu-terbuka')
  // Fokus dipindahkan ke dalam laci supaya papan tik tidak tertinggal di
  // belakang tirai, menekan tombol yang tidak terlihat siapa pun.
  samping.querySelector('.nav-butir')?.focus({ preventScroll: true })
}

function tutupMenu() {
  const samping = document.getElementById('samping')
  if (!samping?.classList.contains('buka')) return
  samping.classList.remove('buka')
  document.body.classList.remove('menu-terbuka')
  const tombol = document.querySelector('[data-aksi="menu"]')
  tombol?.setAttribute('aria-expanded', 'false')
  tombol?.focus({ preventScroll: true })
}

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && menuTerbuka()) tutupMenu()

  // Ctrl+K, atau Cmd+K pada Mac. Dicegat sebelum peramban memakainya untuk
  // kotak alamatnya sendiri — di dalam aplikasi ini, pencarian yang dimaksud
  // orang ketika menekan Ctrl+K adalah pencarian isi, bukan pencarian web.
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k' && !paletTerbuka()) {
    if (!keadaan.profil) return
    ev.preventDefault()
    bukaPalet(keadaan, keHalaman)
  }
})

document.addEventListener('click', async (ev) => {
  const nav = ev.target.closest('[data-halaman]')
  if (nav) {
    // Memilih halaman menutup lacinya. Membiarkannya terbuka berarti halaman
    // yang baru dipilih tertutup oleh menu yang memilihnya.
    if (menuTerbuka()) tutupMenu()

    /*
       Saringan yang dibawa serta, bila ada. Dipakai ubin dasbor supaya daftar
       yang terbuka berjumlah sama persis dengan angka yang barusan ditekan.
       Bentuknya JSON di dalam atribut; kalau isinya rusak, yang hilang hanya
       saringannya — halamannya tetap terbuka.
    */
    let saring = null
    if (nav.dataset.saring) {
      try { saring = JSON.parse(nav.dataset.saring) } catch { saring = null }
    }

    // `data-fokus` membawa satu baris tujuan, mis. berita yang akan dianalisis.
    keHalaman(nav.dataset.halaman, { saring, fokus: nav.dataset.fokus || null })
    return
  }

  const simpulAksi = ev.target.closest('[data-aksi]')
  const aksi = simpulAksi?.dataset.aksi
  if (!aksi) return

  if (aksi === 'buka-berita-daerah') {
    // Detail aman-daerah: dibuka dari daftar berita di ruang wilayah/unit, yang
    // tidak boleh menuju halaman `berita-detail` milik pusat. Beritanya dicari
    // dari salinan yang sudah termuat; id-nya menempel di tombol barisnya.
    const id = simpulAksi.dataset.id
    const b = (keadaan.berita || []).find((x) => String(x.id) === String(id))
    if (b) bukaDetailDaerah(b)
    return
  }
  if (aksi === 'tema') putarTema()
  else if (aksi === 'ulangi-halaman') gambar()
  else if (aksi === 'menu') bukaMenu()
  else if (aksi === 'tutup-menu') tutupMenu()
  else if (aksi === 'cari') bukaPalet(keadaan, keHalaman)
  else if (aksi === 'muat-ulang') { await segarkan(); roti('Data dimuat ulang.', 'positif') }
  else if (aksi === 'keluar') {
    await keluar()
    keadaan.profil = null
    keadaan.halaman = null
    lupakanNilai()
    gambar()
  }
})

/*
   Unduhan yang didahulukan.

   Dipasang pada dokumen, bukan pada tiap butir menu, karena menunya digambar
   ulang setiap kali layar berganti — pemasangan per butir akan hilang bersama
   butirnya, dan menambahkannya kembali di setiap tempat yang menggambar menu
   adalah cara yang paling cepat dilupakan orang berikutnya.

   `pointerover` menangkap tetikus dan pena; `focusin` menangkap papan tik.
   Keduanya perlu: petugas yang menjelajah dengan Tab tidak pernah memicu
   `pointerover` sekalipun, dan justru merekalah yang paling terbantu.
*/
document.addEventListener('pointerover', (ev) => {
  siapkanHalaman(ev.target.closest?.('[data-halaman]')?.dataset.halaman)
}, { passive: true })

document.addEventListener('focusin', (ev) => {
  siapkanHalaman(ev.target.closest?.('[data-halaman]')?.dataset.halaman)
})

window.addEventListener('hashchange', () => {
  const { halaman, fokus } = bacaAlamat(location.hash)
  if (!halaman) return
  // Fokus ikut dibandingkan: berpindah dari satu berita ke berita lain tidak
  // mengubah nama halamannya, dan tanpa perbandingan ini layarnya tidak
  // berganti ketika tombol maju-mundur peramban ditekan.
  if (halaman !== keadaan.halaman || fokus !== keadaan.fokus) keHalaman(halaman, { fokus })
})

// Halaman yang menyaring datanya sendiri meminta gambar ulang lewat acara ini,
// supaya tidak perlu mengimpor balik main.js dan membuat lingkaran impor.
document.addEventListener('gambar-ulang', () => gambar())

// Perpindahan halaman yang membawa berita tertentu. Lewat acara, dengan alasan
// yang sama seperti di atas: halaman tidak boleh mengimpor balik berkas ini.
document.addEventListener('buka-halaman', (ev) => {
  const { halaman, fokus, saring } = ev.detail || {}
  if (!halaman) return

  /*
     Jalur ini tidak tersapu `saringTombolTakBerhak`, dan tidak bisa.

     Tombol yang memakainya menyebut tujuannya di dalam penyimak kliknya —
     `data-aksi="telaah"` di Peringatan Dini, misalnya — bukan di atributnya.
     Dari luar, tombol semacam itu tidak terbaca sebagai tombol navigasi sama
     sekali, sehingga penyapu yang membaca `data-halaman` melewatinya begitu
     saja.

     Karena itu penolakannya di sini, di muara. Yang ditolak diberi tahu
     alasannya di tempat ia berdiri, bukan dipindahkan ke layar penjelasan:
     ia tidak sedang mengikuti tautan dari luar — ia sedang bekerja di sebuah
     halaman, dan memindahkannya membuang apa pun yang sedang ia kerjakan di
     sana.
  */
  if (!bolehBuka(keadaan.profil?.role, halaman)) {
    roti('Halaman itu bukan kewenangan peran Anda.', 'sedang', 3600)
    return
  }

  /*
     `saring` ikut diteruskan, dan sempat tidak.

     Jalur `data-halaman` sudah membawa saringan titipannya sejak lama; jalur
     acara ini hanya membawa `fokus`, sehingga tombol yang menyebut tujuannya
     di dalam penyimak kliknya — satu-satunya bentuk yang bisa dipakai kartu
     yang disusun saat program berjalan — mendarat di halaman tujuan tanpa
     saringan apa pun. Halamannya terbuka, isinya seluruh arsip, dan tidak ada
     satu pun tanda bahwa saringannya hilang di jalan.
  */
  keHalaman(halaman, { fokus, saring })
})

/*
   Sesudah sebuah berita berubah di peramban — disetujui, dikoreksi, ditandai
   tidak valid, atau baru dimasukkan — angka pada lencana menu dan dasbor sudah
   tidak benar lagi. Sebelumnya angka itu baru diperbaiki pada pemuatan ulang
   berikutnya, sehingga analis yang mengosongkan antrean tetap melihat lencana
   berisi puluhan. Yang digambar ulang hanya menunya, bukan seluruh layar.
*/
document.addEventListener('hitung-ulang', () => {
  /*
     Angka SEBELUM dihitung ulang disimpan lebih dulu, dan itu keseluruhan
     gunanya.

     Menu yang digambar ulang diam-diam menyembunyikan satu kabar yang
     justru paling ingin diketahui analis: mana yang BERTAMBAH sementara ia
     sedang mengerjakan sesuatu di layar lain. Angka baru yang muncul tanpa
     tanda apa pun terbaca sebagai angka lama yang salah diingat.

     Yang berdenyut hanya yang naik. Antrean yang berkurang karena analis
     sendiri yang mengosongkannya bukan kabar — ia sudah tahu, ia yang
     melakukannya.
  */
  const sebelum = { ...keadaan.hitungan }

  hitungUlang()
  const nav = document.querySelector('.nav')
  if (!nav || !keadaan.profil) return
  nav.innerHTML = daftarMenu(keadaan.profil.role)

  nav.querySelectorAll('[data-lencana]').forEach((el) => {
    const jenis = el.dataset.lencana
    if ((keadaan.hitungan[jenis] || 0) > (sebelum[jenis] || 0)) el.classList.add('bertambah')
  })
})

/* ------------------------------------------------------------------ data */

/**
 * Kolom yang ditarik. Sengaja disebut satu per satu, bukan `*`.
 *
 * Empat kolom ditambahkan 7 September 2026, dan semuanya ringkas dengan
 * sengaja — kolom panjang seperti `ai_alasan` tetap tinggal di halaman detail
 * yang menarik satu baris, bukan di sini yang menarik empat ribu.
 *
 * `kata_kunci` dan `subkategori_kode` ditambahkan karena panel penilaian mesin
 * di Antrean Telaah selama ini tampil separuh: berkas panelnya menampilkan
 * kata kunci penentu, tetapi kolomnya tidak pernah ikut ditarik, sehingga
 * bagian itu selalu kosong justru di halaman tempat orang memutuskan setuju
 * atau tidak. `ai_provider` dan `ai_classified_at` ditambahkan supaya versi
 * mesin yang menilai sebuah baris bisa dibaca — nilainya sudah lama disimpan
 * untuk keperluan itu dan belum pernah sampai ke layar.
 */
const KOLOM_BERITA = 'id,judul,nama_upt,kanwil_asal,media,platform,link,created_at,'
  + 'tanggal_publikasi,kategori,subkategori,subkategori_kode,sentimen,urgensi,'
  + 'tingkat_perhatian,status_verifikasi,source_type,ringkasan,rekomendasi,'
  + 'ai_confidence,kata_kunci,ai_provider,ai_classified_at,'
  // Tiga kolom kecil yang dibaca mesin saran tindak lanjut (lib/tindak-lanjut.js).
  + 'tier_media,tanggapan_sikap,telaah_wilayah_status,'
  // Untuk jendela 24 jam revisi telaah (migrasi 20261111100000).
  + 'telaah_wilayah_putusan_pertama,telaah_wilayah_pada,telaah_wilayah_oleh,telaah_wilayah_catatan,'
  // Penanda kanwil hasil dugaan (migrasi 20261104030000), dibaca lib/wilayah-berita.js
  // dan keping "wilayah terduga" di halaman kanwil.
  + 'kanwil_terduga,kanwil_dasar'

/** Sekali tarik. Nilai ini di bawah batas baris bawaan PostgREST. */
const UKURAN_TARIK = 500

/**
 * Batas pengaman. Arsip yang lebih panjang dari ini menuntut penyaringan di peladen.
 *
 * Dinaikkan dari 4.000 pada 4 November 2026. Kanwil terbesar (Jawa Barat)
 * sudah 5.330 baris, sehingga bulan lalunya terpotong diam-diam; dan di pusat
 * 4.000 baris terbaru hanya menjangkau sembilan hari sejak penjaring menyetor
 * 3–4 ribu berita sepekan. 12.000 memuat seluruh arsip setiap kanwil dan kira-
 * kira tiga pekan arsip pusat.
 */
const BATAS_TARIK = 12000

/** Berapa halaman ditarik bersamaan. Lebih dari ini hanya mengantre di peladen. */
const TARIK_SEREMPAK = 2

/**
 * Menarik arsip berita, berhalaman sampai habis.
 *
 * Sebelumnya berkas ini menarik 400 baris terbaru dan berhenti, sementara basis
 * data menyimpan lebih dari tujuh ratus. Seluruh angka di layar sebenarnya
 * berbunyi "dari 400 terbaru", dan tidak ada satu kalimat pun yang mengatakannya
 * — pembacanya menyimpulkan sistem salah hitung, dan ia tidak keliru menduga
 * begitu.
 */
async function muatBerita({ sesudahPertama } = {}) {
  const { ambil } = await import('./lib/api.js')
  keadaan.terpotong = false

  /*
     Urutan diberi pengikat `id`. Dengan `created_at` saja, baris yang
     waktunya kembar (satu jalan sheet-sync menyetor puluhan baris pada
     milidetik yang sama) boleh berganti tempat antarhalaman, sehingga satu
     baris terbaca dua kali dan baris lain tidak sama sekali.
  */
  const tarikSekali = (dari) => ambil('berita', {
    select: KOLOM_BERITA,
    deleted_at: 'is.null',
    order: 'created_at.desc,id.desc',
  }, { jangkauan: `${dari}-${dari + UKURAN_TARIK - 1}` })
    .then((h) => h || [])
    // Halaman sesudah ujung arsip: kosong, bukan kegagalan.
    .catch((g) => (g?.status === 416 ? [] : Promise.reject(g)))

  /*
     Ketika peladen sedang sibuk, satu halaman bisa melewati batas waktu kueri
     (57014) padahal permintaan yang sama berhasil sedetik kemudian. Sampai
     18 November 2026 satu kegagalan seperti itu langsung mengosongkan seluruh
     dasbor. Sekarang halaman yang gagal dicoba ulang dua kali dengan jeda.
  */
  const tarik = async (dari) => {
    const jeda = [1500, 4000]
    for (let coba = 0; ; coba++) {
      try {
        return await tarikSekali(dari)
      } catch (g) {
        const bisaUlang = g?.rinci?.code === '57014' || !g?.status || g.status >= 500
        if (!bisaUlang || coba >= jeda.length) throw g
        await new Promise((r) => setTimeout(r, jeda[coba]))
      }
    }
  }

  /*
     Halaman pertama ditarik sendirian: kebanyakan ruang unit dan banyak kanwil
     selesai di situ. Sesudahnya beberapa halaman diminta bersamaan — menarik
     dua puluh empat halaman satu per satu membuat layar pusat menunggu dua
     puluh empat kali perjalanan pulang-pergi.
  */
  const pertama = await tarik(0)
  const kumpulan = [...pertama]
  if (pertama.length < UKURAN_TARIK) return kumpulan

  // Arsip lebih panjang dari satu halaman: layar boleh berdiri lebih dulu
  // dengan halaman terbaru, sementara sisanya menyusul di belakang.
  sesudahPertama?.(tanpaKembar(kumpulan))

  for (let dari = UKURAN_TARIK; dari < BATAS_TARIK; dari += UKURAN_TARIK * TARIK_SEREMPAK) {
    const awal = []
    for (let i = 0; i < TARIK_SEREMPAK && dari + i * UKURAN_TARIK < BATAS_TARIK; i++) {
      awal.push(dari + i * UKURAN_TARIK)
    }
    let halaman
    try {
      halaman = await Promise.all(awal.map(tarik))
    } catch (g) {
      /*
         Halaman pertama sudah di tangan. Lebih berguna menampilkan arsip
         terbaru yang sudah sampai — dan menandainya terpotong — daripada
         membuang semuanya karena halaman lama gagal ditarik.
      */
      console.warn('Penarikan halaman lanjutan berita gagal; menampilkan sebagian.', g)
      keadaan.terpotong = true
      return tanpaKembar(kumpulan)
    }
    for (const h of halaman) kumpulan.push(...h)
    if (halaman.some((h) => h.length < UKURAN_TARIK)) return tanpaKembar(kumpulan)
  }

  // Sampai di sini berarti arsip melewati batas pengaman. Ditandai supaya
  // dasbor menyebutkannya, bukan diam-diam menampilkan sebagian.
  keadaan.terpotong = true
  return tanpaKembar(kumpulan)
}

/** Baris yang bergeser antarhalaman selama penarikan hanya dihitung sekali. */
function tanpaKembar(daftar) {
  const terlihat = new Set()
  return daftar.filter((b) => (terlihat.has(b.id) ? false : (terlihat.add(b.id), true)))
}

/**
 * Menghitung ulang turunan dari `keadaan.berita`.
 *
 * Seluruh aturannya dipinjam dari lib/hitung.js. Tidak ada satu pun penyaring
 * yang ditulis ulang di berkas ini — di situlah dulu angka lencana dan angka
 * dasbor mulai berbeda.
 */
export function hitungUlang() {
  keadaan.dalamLingkup = keadaan.berita.filter((b) => b.kategori !== 'Di Luar Lingkup')
  keadaan.luarLingkup = keadaan.berita.length - keadaan.dalamLingkup.length
  // Lencana Tindak Lanjut dihitung dari tabel penanganan, bukan dari berita;
  // nilainya dipertahankan sampai pemuatan berikutnya selesai.
  keadaan.hitungan = { ...lencana(keadaan.berita), penanganan: keadaan.hitungan?.penanganan || 0 }
}

/**
 * Lencana menu Tindak Lanjut / Klarifikasi UPT: pekerjaan yang sedang
 * menunggu pemegang peran ini — UPT: klarifikasi yang belum diinput; kanwil
 * dan pusat: yang belum diteruskan, klarifikasi yang menunggu dinilai, dan
 * disposisi yang belum dicatat. Kegagalan memuatnya hanya mengosongkan
 * lencana, tidak menjatuhkan layar.
 */
async function hitungPenangananLencana() {
  if (!bolehBuka(keadaan.profil?.role, 'klarifikasi')) return
  try {
    const { muatPenanganan, hitungPenanganan } = await import('./lib/penanganan.js')
    const daftar = await muatPenanganan({ paksa: true })
    keadaan.hitungan = { ...keadaan.hitungan, penanganan: hitungPenanganan(daftar, { peran: keadaan.profil?.role }).tugasSaya }
    // Hanya menu yang digambar ulang: halaman yang sedang diisi tidak boleh
    // kehilangan isiannya karena sebuah lencana selesai dihitung.
    const nav = document.querySelector('.nav')
    if (nav && keadaan.profil) nav.innerHTML = daftarMenu(keadaan.profil.role)
  } catch { /* lencana kosong */ }
}

async function segarkan() {
  if (keadaan.demo) {
    /*
       Data peragaan diunduh hanya di mode peragaan.

       `demo.js` menarik serta mesin klasifikasi dan seluruh taksonomi — sekitar
       seratus kilobita — dan sebelumnya ia diimpor tetap, sehingga setiap
       petugas sungguhan ikut mengunduhnya untuk sesuatu yang tidak akan pernah
       dipanggil sekali pun di jalur mereka.
    */
    const { buatBerita } = await import('./lib/demo.js')
    keadaan.berita = buatBerita()

    /*
       Pada peladen sungguhan, petugas wilayah tidak pernah menerima baris di
       luar wilayahnya — policy RLS yang memotongnya, jauh sebelum data sampai
       ke peramban. Mode peragaan tidak punya peladen, jadi pemotongan itu
       ditiru di sini. Tanpa tiruan ini, layar peragaan ruang wilayah akan
       menampilkan angka nasional dan menyesatkan siapa pun yang memakainya
       untuk menilai bentuk halamannya.
    */
    if (adalahEksternal(keadaan.profil?.role)) {
      const wilayah = keadaan.profil?.assigned_kanwil
      const unit = keadaan.profil?.assigned_upt

      // Ruang unit jauh lebih sempit daripada ruang wilayah, dan perbedaan itu
      // harus terlihat pada peragaannya juga. Ruang unit yang menampilkan
      // sebanyak ruang wilayah akan membuat siapa pun yang menilai bentuknya
      // mengira pembatasan unitnya belum bekerja.
      keadaan.berita = keadaan.berita
        .filter((_, i) => (unit ? i % 17 === 0 : i % 4 === 0))
        .map((b) => ({
          ...b,
          kanwil_asal: wilayah,
          ...(unit ? { nama_upt: unit } : {}),
        }))
    }
    keadaan.kesehatan = {
      status: 'sehat', masuk_sehari: 6, masuk_sepekan: 41, masuk_pekan_lalu: 38,
      perubahan_persen: 8, sinkron_jeda_menit: 3, baris_jeda_jam: 2, sinkron_gagal_sehari: 0,
    }
  } else {
    return segarkanBertahap()
  }

  // Berita di luar lingkup tetap tersimpan dan tetap bisa ditelaah di Pusat
  // Data Berita, tetapi tidak ikut menjadi angka. Perkara Rutan KPK bukan
  // beban unit Pemasyarakatan mana pun, dan unggahan berbahasa asing yang
  // kebetulan memuat kata "lapas" bukan pemberitaan sama sekali.
  hitungUlang()
  gambar()
  hitungPenangananLencana()
}

/*
   Memuat arsip secara bertahap.

   Sampai 8 Desember 2026 layar pertama sesudah masuk menunggu SELURUH arsip
   (sampai 12.000 baris, dua puluh empat permintaan) sebelum satu angka pun
   tergambar. Di pusat itu berarti puluhan detik menatap layar nyala. Sekarang
   layar berdiri begitu halaman terbaru (500 baris) tiba; sisanya ditarik di
   belakang, dan halaman data digambar ulang sekali ketika arsip lengkap.
   Pemeriksaan kesehatan aliran ditanyakan bersamaan, tidak lagi sesudahnya.
*/
let generasiMuat = 0

/** Halaman yang isinya murni turunan arsip dan aman digambar ulang. */
const HALAMAN_DATA = new Set([
  'dasbor', 'briefing', 'berita', 'peringatan', 'negatif', 'positif', 'laporan',
  'analisis', 'tren', 'narasi', 'jaringan', 'profil-media', 'komando', 'ruang',
  'deteksi-lonjakan', 'analisis-berita', 'analisis-tindak', 'kanwil-dasbor',
  'upt-dasbor', 'wilayah-berita', 'kanwil-riwayat', 'wilayah-unit',
])

function pitaArsip(nyala) {
  let pita = document.getElementById('pita-arsip')
  if (!nyala) { pita?.remove(); return }
  if (pita) return
  pita = document.createElement('div')
  pita.id = 'pita-arsip'
  pita.setAttribute('role', 'status')
  pita.innerHTML = '<span class="pita-arsip-putar" aria-hidden="true"></span>'
    + 'Menyusun arsip lengkap\u2026 angka akan diperbarui sebentar lagi.'
  document.body.appendChild(pita)
}

function sedangMengisi() {
  const el = document.activeElement
  return Boolean(el && akar.contains(el) && el.matches('input, textarea, select, [contenteditable="true"]'))
}

async function ambilKesehatan() {
  try {
    const { panggilFungsi } = await import('./lib/api.js')
    return await panggilFungsi('kesehatan_asupan')
  } catch {
    return null
  }
}

function segarkanBertahap() {
  const generasi = ++generasiMuat
  const masihBerlaku = () => generasi === generasiMuat
  const kesehatan = ambilKesehatan()
  const tunda = (ms) => new Promise((r) => setTimeout(() => r(undefined), ms))

  return new Promise((selesai) => {
    let tampil = false
    const tampilkan = () => {
      if (tampil) return
      tampil = true
      hitungUlang()
      gambar()
      hitungPenangananLencana()
      selesai()
    }

    muatBerita({
      sesudahPertama: async (pertama) => {
        if (!masihBerlaku()) return
        keadaan.berita = pertama
        keadaan.galatMuat = null
        keadaan.memuatSisa = true
        // Kesehatan aliran ditunggu sebentar saja; bilahnya menyusul bila lambat.
        const k = await Promise.race([kesehatan, tunda(1200)])
        if (k !== undefined) keadaan.kesehatan = k
        if (!masihBerlaku()) return
        pitaArsip(true)
        tampilkan()
      },
    })
      .then((semua) => {
        if (!masihBerlaku()) return
        keadaan.berita = semua
        keadaan.galatMuat = null
      })
      .catch((galat) => {
        if (!masihBerlaku()) return
        /*
           Kegagalan memuat TIDAK sama dengan arsip kosong, dan layar harus bisa
           membedakannya. Habis waktu (57014) diterjemahkan tersendiri: kalimat
           mentahnya, "canceling statement due to statement timeout", terbaca
           sebagai sistem rusak padahal yang terjadi hanya kueri yang lambat.
        */
        const kode = galat?.rinci?.code
        keadaan.galatMuat = kode === '57014'
          ? 'Peladen terlalu lama menjawab, sehingga penarikan berita dihentikan. Coba muat ulang beberapa saat lagi; bila terus berulang, laporkan ke administrator pusat.'
          : pesanRamah(galat)
        roti(keadaan.galatMuat, 'kritis', 6000)
        if (!tampil) keadaan.berita = []
      })
      .finally(async () => {
        if (!masihBerlaku()) return
        keadaan.memuatSisa = false
        pitaArsip(false)
        keadaan.kesehatan = await kesehatan
        if (!masihBerlaku()) return
        if (!tampil) { tampilkan(); return }

        // Arsip lengkap tiba sesudah layar berdiri.
        hitungUlang()
        globalThis.dispatchEvent(new CustomEvent('arsip-diperbarui'))
        if (HALAMAN_DATA.has(keadaan.halaman) && !sedangMengisi()) {
          gambar()
        } else {
          const nav = document.querySelector('.nav')
          if (nav && keadaan.profil) nav.innerHTML = daftarMenu(keadaan.profil.role)
        }
      })
  })
}

async function mulaiSesi(profil, { baruMasuk = false } = {}) {
  keadaan.profil = profil
  /*
     Masuk lewat layar masuk SELALU mendarat di dasbor peran itu.

     Alamat yang tertinggal di peramban (`#profil` dari masa penguncian sandi
     awal, atau halaman terakhir sebelum keluar) dulu ikut dipakai, sehingga
     petugas yang baru masuk bisa langsung terdampar di layar yang tidak ia
     minta. Alamat hanya dihormati saat sesi lama dipulihkan — memuat ulang
     halaman, atau membuka tautan berita yang dibagikan rekan.
  */
  const { halaman, fokus } = baruMasuk ? { halaman: null, fokus: null } : bacaAlamat(location.hash)
  keadaan.halaman = (halaman && bolehBuka(profil.role, halaman)) ? halaman : halamanAwal(profil.role)
  keadaan.fokus = fokus
  if (baruMasuk) history.replaceState(null, '', `#${keadaan.halaman}`)

  /*
     Modul halaman pertama diunduh berbarengan dengan datanya, bukan sesudahnya.

     Tanpa baris ini, layar pertama sesudah masuk selalu berkedip lewat kerangka
     abu-abu — data sudah siap, tetapi halamannya baru mulai diunduh. Keduanya
     tidak saling bergantung, jadi tidak ada alasan menjalankannya berurutan.
     Kegagalannya diabaikan di sini; `gambar()` yang akan menampilkan layar
     galatnya beserta tombol coba lagi.
  */
  const modul = muatHalaman(keadaan.halaman).catch(() => { /* ditangani gambar() */ })
  langkahNyala('arsip')
  await Promise.all([segarkan(), modul])
  langkahNyala('layar')

  /*
     Sesudah layar pertama berdiri, sisa menu peran ini diunduh saat peramban
     sedang menganggur. Yang didahulukan hanya empat butir teratas: itulah yang
     dibuka orang setiap hari, sedangkan sisanya sudah cukup terlayani oleh
     unduhan saat tetikus menyentuh menunya.
  */
  if (!keadaan.demo) import('./lib/lokasi.js').then((m) => m.catatLokasiBilaDiizinkan(profil)).catch(() => {})

  const nganggur = globalThis.requestIdleCallback || ((f) => setTimeout(f, 1200))
  nganggur(() => {
    menuUntuk(profil.role)
      .flatMap((g) => g.butir)
      .slice(0, 4)
      .forEach((b) => siapkanHalaman(b.id))
  })
}

/* ------------------------------------------------- kegagalan yang menyeluruh */

/**
 * Layar terakhir, ketika yang gagal bukan sebuah halaman melainkan aplikasinya.
 *
 * `gambar()` sudah menangkap halaman yang melempar galat, dan penunjuk halaman
 * sudah menangkap modul yang gagal diunduh. Yang tidak tertangkap keduanya
 * adalah kegagalan sebelum keduanya sempat berjalan — modul inti yang gagal
 * diunduh, atau galat pada `mulai()` itu sendiri. Tanpa jaring ini, yang
 * terjadi bukan pesan galat melainkan kerangka abu-abu di `index.html` yang
 * berdenyut selamanya, dan yang melihatnya menyimpulkan sistemnya lambat lalu
 * menunggu — kadang lama sekali.
 *
 * Sengaja tidak memakai satu pun modul: yang sedang ditangani di sini justru
 * kemungkinan bahwa modul tidak bisa dimuat.
 */
function layarRuntuh(pesan) {
  if (document.getElementById('runtuh')) return
  const kotak = document.createElement('div')
  kotak.id = 'runtuh'
  kotak.setAttribute('role', 'alert')
  kotak.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;'
    + 'padding:24px;background:#0B1220;color:#E8EDF7;font:15px/1.6 system-ui,sans-serif'
  kotak.innerHTML = `<div style="max-width:46ch;text-align:left">
    <div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;opacity:.6">Trans-Siber PAS</div>
    <h1 style="font-size:1.25rem;margin:8px 0 10px">Aplikasi gagal dimuat</h1>
    <p style="margin:0 0 6px">Sebagian berkas aplikasi tidak sampai ke peramban. Ini
    hampir selalu berarti sambungan jaringan terputus di tengah pemuatan — bukan
    data yang rusak.</p>
    <p style="margin:0 0 16px;opacity:.7;font-size:13px">Rincian: ${String(pesan || 'tidak diketahui').slice(0, 200).replace(/[<&]/g, '')}</p>
    <button id="runtuh-ulang" style="font:inherit;padding:9px 16px;border-radius:8px;border:0;
      background:#2F6BD8;color:#fff;cursor:pointer">Muat ulang halaman</button>
  </div>`
  document.body.appendChild(kotak)
  document.getElementById('runtuh-ulang').addEventListener('click', () => location.reload())
}

/*
   Hanya kegagalan SEBELUM layar pertama berdiri yang memunculkan layar runtuh.

   Sesudah itu, galat yang lewat ke sini datang dari sesuatu yang kecil — sebuah
   bagan, sebuah unduhan yang gagal — dan menutupi seluruh layar yang sedang
   dipakai analis karenanya jauh lebih merugikan daripada membiarkannya tercatat
   di konsol saja.
*/
let layarPertamaBerdiri = false

addEventListener('error', (ev) => {
  if (layarPertamaBerdiri) return
  layarRuntuh(ev.message || ev.error?.message)
})

addEventListener('unhandledrejection', (ev) => {
  if (layarPertamaBerdiri) return
  layarRuntuh(ev.reason?.message || ev.reason)
})

/* --------------------------------------------------- sambungan yang terputus */

/**
 * Bilah tetap ketika peramban menyatakan dirinya luring.
 *
 * Yang diperbaiki: sampai 3 September 2026, petugas yang kehilangan jaringan
 * hanya melihat "Tidak dapat menghubungi peladen" sekali, sebagai roti yang
 * hilang sesudah beberapa detik — lalu layar penuh angka yang masih terlihat
 * benar. Angka itu memang benar; ia hanya bukan angka hari ini. Bilah ini
 * bertahan selama sambungannya belum kembali, sebab keadaannya juga bertahan.
 *
 * `navigator.onLine` hanya tahu ada tidaknya sambungan ke jaringan lokal, bukan
 * ada tidaknya jalan ke Supabase — jadi ia bisa berkata "daring" pada jaringan
 * kantor yang memblokir. Karena itu bilah ini menyatakan yang memang
 * diketahuinya, tidak lebih.
 */
function bilahLuring() {
  const ada = document.getElementById('luring')
  if (navigator.onLine) { ada?.remove(); return }
  if (ada) return

  const bilah = document.createElement('div')
  bilah.id = 'luring'
  bilah.className = 'bilah-luring'
  bilah.setAttribute('role', 'status')
  bilah.innerHTML = '<b>Perangkat sedang luring.</b> Angka di layar berasal dari '
    + 'pemuatan terakhir dan tidak lagi diperbarui. Perubahan yang Anda simpan '
    + 'sekarang tidak akan sampai ke peladen.'
  document.body.appendChild(bilah)
}

addEventListener('online', () => {
  bilahLuring()
  if (keadaan.profil) roti('Sambungan kembali. Memuat ulang data…', 'positif')
  if (keadaan.profil) segarkan()
})
addEventListener('offline', bilahLuring)

/* ------------------------------------------------------------------ mulai */

async function mulai() {
  pasangTema(temaTersimpan())
  langkahNyala('sesi')

  if (keadaan.demo) {
    const { profilDemo } = await import('./lib/demo.js')
    const peran = new URLSearchParams(location.search).get('peran') || 'media_intelligence_analyst'
    await mulaiSesi(profilDemo(PERAN[peran] ? peran : 'media_intelligence_analyst'))
    return
  }

  const sesi = muatSesi()
  if (!sesi) { gambar(); return }

  /*
     Profil selalu ditarik ulang dari peladen saat aplikasi dibuka.

     Sampai 9 November 2026 profil yang tersimpan di peramban langsung dipakai
     bila ada. Akibatnya dua: (1) sesi yang refresh token-nya sudah mati tetap
     tampil "masuk", tetapi setiap tindakan ditolak; (2) profil simpanan dari
     versi lama — ketika kueri profil belum disaring per akun — bisa milik orang
     lain dan membawa penanda sandi awal orang itu, sehingga pemilik peramban
     terkunci di halaman Profil akun yang bukan miliknya. Simpanan hanya dipakai
     sebagai cadangan bila peladen tidak terjangkau sama sekali.
  */
  try {
    let profil = null
    try {
      profil = await muatProfil()
    } catch (galat) {
      if (galat?.status !== 0) throw galat
      const simpanan = profilSekarang()
      if (simpanan?.auth_user_id && simpanan.auth_user_id === sesi.user?.id) profil = simpanan
      else throw galat
    }
    if (!profil) throw new Error('Profil pengguna tidak ditemukan.')
    await mulaiSesi(profil)
  } catch (galat) {
    console.warn('Sesi tersimpan tidak dapat dipulihkan:', galat)
    await keluar().catch(() => {})
    keadaan.profil = null
    gambar()
  }
}

/*
   Refresh token yang ditolak GoTrue berarti sesi ini sudah selesai. api.js
   membersihkan simpanannya; di sini petugas dikembalikan ke layar masuk dengan
   penjelasan, bukan dibiarkan di layar yang setiap tombolnya gagal.
*/
addEventListener('sesi-berakhir', () => {
  if (!keadaan.profil || keadaan.demo) return
  keadaan.profil = null
  gambar()
  roti('Sesi Anda sudah berakhir. Silakan masuk kembali.', 'sedang', 6000)
})

mulai()
  .then(() => {
    // Sejak titik ini, galat yang lewat bukan lagi "aplikasi tidak bisa dimuat"
    // melainkan "sesuatu di dalam aplikasi gagal", dan penanganannya berbeda.
    layarPertamaBerdiri = true
    // Layar nyala dipadamkan di sini, bukan di dalam gambar(), sebab
    // gambar() berjalan berkali-kali sepanjang hari; yang boleh
    // memadamkannya hanya yang PERTAMA, dan hanya titik ini yang tahu
    // bedanya.
    padamkanNyala()
    pasangSorot()
    bilahLuring()
  })
  .catch((galat) => {
    console.error(galat)
    layarRuntuh(galat?.message)
  })

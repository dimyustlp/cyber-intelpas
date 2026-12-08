// Menyusun ulang daftar <link rel="modulepreload"> di web/index.html dari
// grafik impor statis web/js/main.js. Jalankan: node tools/susun-modulepreload.mjs
import fs from 'node:fs'
import path from 'node:path'

const akar = path.resolve('web')
const urut = []
function jalan(berkas) {
  if (urut.includes(berkas)) return
  urut.push(berkas)
  const isi = fs.readFileSync(berkas, 'utf8')
  for (const m of isi.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)) {
    jalan(path.resolve(path.dirname(berkas), m[1]))
  }
}
jalan(path.join(akar, 'js/main.js'))

const baris = urut.map((f) => `<link rel="modulepreload" href="${path.relative(akar, f).split(path.sep).join('/')}">`)
const indeks = path.join(akar, 'index.html')
let html = fs.readFileSync(indeks, 'utf8')
html = html.replace(/(<link rel="modulepreload"[^>]*>\n)+/, `${baris.join('\n')}\n`)
fs.writeFileSync(indeks, html)
console.log(`${baris.length} modul diumumkan.`)

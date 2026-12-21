/**
 * Merangkai fungsi peladen Vercel web/api/laporan-harian.mjs dari
 * tools/api-laporan/entri.ts dan modul supabase/functions/laporan-harian/.
 *
 * Hasilnya satu berkas tanpa ketergantungan, sehingga folder web/ tetap tidak
 * butuh package.json dan tidak ada langkah build di Vercel.
 *
 *   npm install            (sekali, memasang esbuild dan pdf-lib)
 *   node tools/susun-api-laporan.mjs
 */
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const akar = fileURLToPath(new URL('..', import.meta.url))

const petaEsm = {
  name: 'peta-esm-sh',
  setup(b) {
    // Edge Function memuat pdf-lib dari esm.sh; di sini dari node_modules.
    b.onResolve({ filter: /^https:\/\/esm\.sh\/pdf-lib@/ }, async () => ({
      path: (await b.resolve('pdf-lib', { resolveDir: akar, kind: 'import-statement' })).path,
    }))
  },
}

await build({
  entryPoints: [`${akar}tools/api-laporan/entri.ts`],
  outfile: `${akar}web/api/laporan-harian.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  plugins: [petaEsm],
  legalComments: 'inline',
  banner: { js: '// Berkas hasil rangkaian tools/susun-api-laporan.mjs. Jangan disunting langsung.' },
  logLevel: 'info',
})

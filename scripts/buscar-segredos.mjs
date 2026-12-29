// Falha se houver token, chave ou e-mail pessoal no código ou no build.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const IGNORAR = new Set(['node_modules', '.git', 'test-results', 'playwright-report', 'capturas', '.wrangler'])
const PADROES = [
  ['token do GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})/g],
  ['chave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['chave de nuvem', /\b(?:AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{24,})\b/g],
  ['cabeçalho com credencial', /Bearer\s+[A-Za-z0-9_\-.]{20,}/g],
  ['e-mail', /\b[A-Za-z0-9._%+-]+@(?:gmail|outlook|hotmail|yahoo|icloud)\.[a-z.]{2,}|@[a-z0-9-]+\.ind\.br/gi],
]

function* arquivos(dir) {
  for (const nome of readdirSync(dir)) {
    if (IGNORAR.has(nome)) continue
    const c = join(dir, nome)
    if (statSync(c).isDirectory()) yield* arquivos(c)
    else yield c
  }
}

let lidos = 0
let achados = 0
for (const f of arquivos('.')) {
  if (/\.(png|woff2?|ico)$/.test(f)) continue
  lidos++
  const texto = readFileSync(f, 'utf8')
  for (const [tipo, re] of PADROES) {
    for (const m of texto.matchAll(re)) {
      achados++
      // Mostra só o começo: o próprio log não pode vazar o segredo.
      console.error(`${f}: ${tipo} (${m[0].slice(0, 6)}…)`)
    }
  }
}
console.log(`${lidos} arquivos verificados, ${achados} ocorrências${existsSync('dist') ? ' (inclui dist)' : ' (sem dist)'}`)
process.exit(achados ? 1 : 0)

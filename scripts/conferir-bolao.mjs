// Confere um servidor do bolão que já está rodando e apaga o que criou.
// Uso: URL_BOLAO=... CONVITE=... ORIGEM=... node scripts/conferir-bolao.mjs
import { randomBytes, randomUUID } from 'node:crypto'

const { URL_BOLAO, CONVITE, ORIGEM = 'https://devgabrielsl.github.io' } = process.env
let falhou = false
const conferir = (nome, ok, extra = '') => {
  falhou ||= !ok
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome} ${extra}`)
}
const pedir = async (metodo, caminho, { quem, corpo, origem = ORIGEM } = {}) => {
  const r = await fetch(URL_BOLAO + caminho, {
    method: metodo,
    headers: { Origin: origem, ...(quem ? { Authorization: `Bearer ${quem.id}.${quem.chave}` } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    signal: AbortSignal.timeout(15000),
  })
  return { status: r.status, cors: r.headers.get('access-control-allow-origin'), j: await r.json().catch(() => null) }
}
const novo = () => ({ id: randomUUID(), chave: randomBytes(32).toString('hex') })
const [a, b] = [novo(), novo()]
const sufixo = randomBytes(3).toString('hex')

const pre = await pedir('OPTIONS', '/resumo')
conferir('preflight do app', pre.status === 204 && pre.cors === ORIGEM)
conferir('outra origem recusada', (await pedir('GET', '/placar', { origem: 'https://outro.exemplo' })).status === 403)
conferir('convite errado recusado', (await pedir('POST', '/entrar', { corpo: { ...a, convite: 'x'.repeat(24), apelido: 'x1' } })).j?.codigo === 'convite')
try {
  const ea = await pedir('POST', '/entrar', { corpo: { ...a, convite: CONVITE, apelido: `teste ${sufixo}a` } })
  conferir('entrar', ea.status === 200, `(${ea.status} ${ea.j?.codigo ?? ''})`)
  conferir('entrar de novo não duplica', (await pedir('POST', '/entrar', { corpo: { ...a, convite: CONVITE, apelido: `teste ${sufixo}a` } })).j?.participantes.filter((p) => p.id === a.id).length === 1)
  conferir('apelido repetido recusado', (await pedir('POST', '/entrar', { corpo: { ...b, convite: CONVITE, apelido: `TESTE ${sufixo}A` } })).status === 409)
  await pedir('POST', '/entrar', { corpo: { ...b, convite: CONVITE, apelido: `teste ${sufixo}b` } })
  await pedir('PUT', '/palpite', { quem: a, corpo: { palpite: 40 } })
  await pedir('PUT', '/resumo', { quem: a, corpo: { latas: 2, copos: 1, ml: 1146 } })
  const visto = (await pedir('GET', '/placar', { quem: b })).j.participantes.find((p) => p.id === a.id)
  conferir('o outro vê o total', visto.latas === 2 && visto.copos === 1 && visto.ml === 1146)
  if (Date.now() < Date.parse('2027-02-01T03:00:00Z')) conferir('palpite alheio é segredo', visto.palpite === null && visto.temPalpite)
  conferir('chave errada recusada', (await pedir('GET', '/placar', { quem: { id: a.id, chave: b.chave } })).status === 401)
} finally {
  for (const q of [b, a]) await pedir('DELETE', '/eu', { quem: q })
  conferir('participantes de teste apagados', (await pedir('GET', '/placar', { quem: a })).status === 401 && (await pedir('GET', '/placar', { quem: b })).status === 401)
}
process.exitCode = falhou ? 1 : 0

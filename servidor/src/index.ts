import { apelidoUnico, limparApelido, PALPITE_MAXIMO, PRAZO_PALPITE, type Participante, type Placar } from '../../src/nucleo/bolao'

/** Só o que usamos do D1 e do limitador, sem dependências. */
export interface Comando {
  bind(...v: (string | number | null)[]): Comando
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<{ meta: { changes: number } }>
}
export interface Ambiente {
  DB: { prepare(sql: string): Comando }
  /** Código do convite. Fica em um segredo da Cloudflare. */
  CONVITE: string
  /** Endereços do app, separados por vírgula. */
  ORIGENS: string
  LIMITE?: { limit(o: { key: string }): Promise<{ success: boolean }> }
}

interface Linha {
  id: string
  chave: string
  apelido: string
  dono: number
  palpite: number | null
  latas: number
  copos: number
  ml: number
  enviado_em: string | null
}

const VAGAS = 40
const CORPO_MAXIMO = 2000
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const CHAVE = /^[0-9a-f]{64}$/

class Recusa extends Error {
  readonly status: number
  readonly codigo: string
  constructor(status: number, codigo: string, mensagem: string) {
    super(mensagem)
    this.status = status
    this.codigo = codigo
  }
}

async function sha256(t: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Compara resumos de tamanho fixo sem parar na primeira diferença. */
function iguais(a: string, b: string): boolean {
  let d = a.length ^ b.length
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length)
  return d === 0
}

async function corpo(req: Request): Promise<Record<string, unknown>> {
  const t = await req.text()
  if (t.length > CORPO_MAXIMO) throw new Recusa(413, 'formato', 'Pedido grande demais.')
  try {
    const j: unknown = JSON.parse(t)
    if (typeof j === 'object' && j !== null && !Array.isArray(j)) return j as Record<string, unknown>
  } catch {
    // cai na recusa abaixo
  }
  throw new Recusa(400, 'formato', 'Pedido inválido.')
}

function inteiro(v: unknown, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) throw new Recusa(400, 'formato', 'Número fora do esperado.')
  return v
}

async function limitar(env: Ambiente, chave: string): Promise<void> {
  if (env.LIMITE && !(await env.LIMITE.limit({ key: chave })).success) throw new Recusa(429, 'limite', 'Muitos pedidos. Espere um minuto.')
}

async function quem(req: Request, env: Ambiente): Promise<Linha> {
  const m = /^Bearer ([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new Recusa(401, 'fora', 'Você não está neste bolão.')
  await limitar(env, m[1]!)
  const l = await env.DB.prepare('SELECT * FROM participantes WHERE id = ?').bind(m[1]!).first<Linha>()
  if (!l || !iguais(l.chave, await sha256(m[2]!))) throw new Recusa(401, 'fora', 'Você não está neste bolão.')
  return l
}

async function placar(env: Ambiente, eu: string): Promise<Placar> {
  const agora = Date.now()
  const { results } = await env.DB.prepare('SELECT id, apelido, dono, palpite, latas, copos, ml, enviado_em FROM participantes').all<Linha>()
  return {
    agora: new Date(agora).toISOString(),
    participantes: results.map(
      (l): Participante => ({
        id: l.id,
        apelido: l.apelido,
        dono: l.dono === 1,
        eu: l.id === eu,
        // O segredo é guardado aqui, não no app: ninguém o lê pela rede.
        palpite: l.id === eu || agora >= PRAZO_PALPITE ? l.palpite : null,
        temPalpite: l.palpite !== null,
        latas: l.latas,
        copos: l.copos,
        ml: l.ml,
        enviadoEm: l.enviado_em,
      }),
    ),
  }
}

async function entrar(req: Request, env: Ambiente): Promise<Placar> {
  await limitar(env, `ip:${req.headers.get('CF-Connecting-IP') ?? ''}`)
  const c = await corpo(req)
  if (!env.CONVITE || typeof c['convite'] !== 'string' || !iguais(await sha256(env.CONVITE), await sha256(c['convite']))) {
    throw new Recusa(403, 'convite', 'Este convite não vale. Peça o link de novo.')
  }
  const { id, chave } = c
  if (typeof id !== 'string' || !UUID.test(id) || typeof chave !== 'string' || !CHAVE.test(chave)) throw new Recusa(400, 'formato', 'Pedido inválido.')
  const apelido = typeof c['apelido'] === 'string' ? limparApelido(c['apelido']) : null
  if (!apelido) throw new Recusa(400, 'apelido', 'Use um apelido de 2 a 20 caracteres.')

  const hash = await sha256(chave)
  const antes = await env.DB.prepare('SELECT * FROM participantes WHERE id = ?').bind(id).first<Linha>()
  if (antes) {
    // A resposta anterior se perdeu no caminho: a vaga já existe e é a mesma.
    if (!iguais(antes.chave, hash)) throw new Recusa(401, 'fora', 'Você não está neste bolão.')
    return placar(env, id)
  }
  let mudou: number
  try {
    // Vaga, dono e apelido decididos em um só comando: dois pedidos juntos não furam a regra.
    const r = await env.DB.prepare(
      `INSERT INTO participantes (id, chave, apelido, apelido_unico, dono, entrou_em)
       SELECT ?, ?, ?, ?, NOT EXISTS (SELECT 1 FROM participantes WHERE dono = 1), ?
       WHERE (SELECT COUNT(*) FROM participantes) < ${VAGAS}`,
    )
      .bind(id, hash, apelido, apelidoUnico(apelido), new Date().toISOString())
      .run()
    mudou = r.meta.changes
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) throw new Recusa(409, 'apelido', 'Já tem alguém com esse apelido. Escolha outro.')
    throw e
  }
  if (mudou === 0) throw new Recusa(403, 'cheio', 'O bolão está cheio.')
  return placar(env, id)
}

async function atender(req: Request, env: Ambiente): Promise<unknown> {
  const { pathname } = new URL(req.url)
  const rota = `${req.method} ${pathname}`
  if (rota === 'POST /entrar') return entrar(req, env)

  const eu = await quem(req, env)
  if (rota === 'GET /placar') return placar(env, eu.id)

  if (rota === 'PUT /resumo') {
    const c = await corpo(req)
    await env.DB.prepare('UPDATE participantes SET latas = ?, copos = ?, ml = ?, enviado_em = ? WHERE id = ?')
      .bind(inteiro(c['latas'], 20000), inteiro(c['copos'], 20000), inteiro(c['ml'], 50_000_000), new Date().toISOString(), eu.id)
      .run()
    return placar(env, eu.id)
  }

  if (rota === 'PUT /palpite') {
    if (Date.now() >= PRAZO_PALPITE) throw new Recusa(403, 'prazo', 'O prazo dos palpites acabou em 31 de janeiro.')
    const c = await corpo(req)
    await env.DB.prepare('UPDATE participantes SET palpite = ? WHERE id = ?').bind(inteiro(c['palpite'], PALPITE_MAXIMO), eu.id).run()
    return placar(env, eu.id)
  }

  if (rota === 'DELETE /eu') {
    await env.DB.prepare('DELETE FROM participantes WHERE id = ?').bind(eu.id).run()
    return { ok: true }
  }

  const alvo = /^DELETE \/participantes\/([0-9a-f-]{36})$/.exec(rota)?.[1]
  if (alvo) {
    if (eu.dono !== 1) throw new Recusa(403, 'permissao', 'Só quem criou o bolão pode remover alguém.')
    if (alvo === eu.id) throw new Recusa(400, 'formato', 'Para sair, use a opção de sair.')
    await env.DB.prepare('DELETE FROM participantes WHERE id = ?').bind(alvo).run()
    return placar(env, eu.id)
  }
  throw new Recusa(404, 'formato', 'Caminho desconhecido.')
}

export default {
  async fetch(req: Request, env: Ambiente): Promise<Response> {
    const origem = req.headers.get('Origin') ?? ''
    const aceita = env.ORIGENS.split(',').includes(origem)
    const cabecalhos: Record<string, string> = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
      ...(aceita ? { 'Access-Control-Allow-Origin': origem } : {}),
    }
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: aceita ? 204 : 403,
        headers: { ...cabecalhos, 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' },
      })
    }
    const responder = (dados: unknown, status = 200) => Response.json(dados, { status, headers: cabecalhos })
    if (!aceita) return responder({ codigo: 'origem', mensagem: 'Origem não aceita.' }, 403)
    try {
      return responder(await atender(req, env))
    } catch (e) {
      if (e instanceof Recusa) return responder({ codigo: e.codigo, mensagem: e.message }, e.status)
      // O detalhe do erro não vai para a resposta.
      return responder({ codigo: 'servidor', mensagem: 'O servidor do bolão falhou. Tente mais tarde.' }, 500)
    }
  },
}

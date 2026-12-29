import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import servidor, { type Ambiente, type Comando } from '../servidor/src/index'

/** O servidor de verdade, com o SQL de verdade, sobre o SQLite do Node no lugar do D1. */
export class BolaoLocal {
  static ORIGEM = 'http://localhost:4173'
  online = true
  /** Aplica o pedido, mas a resposta se perde. */
  perderProximaResposta = false
  pedidos: { rota: string; corpo: string }[] = []
  readonly env: Ambiente
  private readonly db = new DatabaseSync(':memory:')

  constructor(convite = 'convite-de-teste') {
    this.db.exec(readFileSync('servidor/migrations/0001_inicio.sql', 'utf8'))
    const comando = (sql: string, v: (string | number | null)[] = []): Comando => ({
      bind: (...n) => comando(sql, n),
      first: async <T>() => (this.db.prepare(sql).get(...v) as T | undefined) ?? null,
      all: async <T>() => ({ results: this.db.prepare(sql).all(...v) as T[] }),
      run: async () => ({ meta: { changes: Number(this.db.prepare(sql).run(...v).changes) } }),
    })
    this.env = { DB: { prepare: (sql) => comando(sql) }, CONVITE: convite, ORIGENS: BolaoLocal.ORIGEM }
  }

  linhas(): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM participantes ORDER BY apelido').all() as Record<string, unknown>[]
  }

  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    if (!this.online) throw new TypeError('Failed to fetch')
    const cabecalhos = new Headers(init.headers)
    if (!cabecalhos.has('Origin')) cabecalhos.set('Origin', BolaoLocal.ORIGEM)
    // Request do navegador proíbe definir Origin; o objeto simples serve ao servidor.
    const req = { url, method: init.method ?? 'GET', headers: cabecalhos, text: async () => String(init.body ?? '') } as unknown as Request
    this.pedidos.push({ rota: `${req.method} ${new URL(url).pathname}`, corpo: String(init.body ?? '') })
    const r = await servidor.fetch(req, this.env)
    if (this.perderProximaResposta) {
      this.perderProximaResposta = false
      throw new TypeError('Failed to fetch')
    }
    return r
  }
}

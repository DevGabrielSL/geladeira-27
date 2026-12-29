import { createHash } from 'node:crypto'
import type { Registro } from '../src/nucleo/tipos'

/** GitHub simulado com as regras que importam: sha, 409, 422, 404 e 401. */
export class GitHubFalso {
  arquivos = new Map<string, { texto: string; sha: string; bytes: Buffer }>()
  commits: { caminho: string; mensagem: string }[] = []
  online = true
  tokenValido = true
  privado = true
  escrita = true
  /** Aplica a gravação, mas a resposta se perde no caminho. */
  perderProximaResposta = false
  /** Executa logo antes do próximo PUT: simula outro aparelho no meio. */
  antesDoPut: (() => void | Promise<void>) | null = null
  conflitos = 0

  static sha(bytes: Buffer): string {
    return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  }

  por(caminho: string, conteudo: string | Buffer): void {
    const bytes = Buffer.from(conteudo as string)
    this.arquivos.set(caminho, { texto: bytes.toString('utf8'), sha: GitHubFalso.sha(bytes), bytes })
  }

  fotos(): [string, Buffer][] {
    return [...this.arquivos].filter(([c]) => c.startsWith('fotos/')).map(([c, a]) => [c, a.bytes])
  }

  itens(caminho: string): Registro[] {
    const a = this.arquivos.get(caminho)
    return a ? (JSON.parse(a.texto) as { itens: Registro[] }).itens : []
  }

  fetch = async (entrada: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(entrada))
    const metodo = init?.method ?? 'GET'
    await new Promise((r) => setTimeout(r, 1))
    if (!this.online) throw new TypeError('Failed to fetch')
    const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })
    if (!this.tokenValido) return json({ message: 'Bad credentials' }, 401)
    const m = /^\/repos\/[^/]+\/[^/]+(?:\/(contents|git\/blobs)(?:\/(.+))?)?$/.exec(url.pathname)
    if (!m) return json({ message: 'Not Found' }, 404)
    if (!m[1]) return json({ private: this.privado })
    if (m[1] === 'git/blobs') return this.escrita ? json({ sha: 'x' }, 201) : json({ message: 'Resource not accessible' }, 403)
    const caminho = decodeURIComponent(m[2]!)
    if (metodo === 'GET') {
      const a = this.arquivos.get(caminho)
      return a ? json({ sha: a.sha, encoding: 'base64', content: a.bytes.toString('base64') }) : json({}, 404)
    }
    const gancho = this.antesDoPut
    this.antesDoPut = null
    await gancho?.()
    const corpo = JSON.parse(String(init?.body)) as { sha?: string; content: string; message: string }
    const atual = this.arquivos.get(caminho)
    if (atual && !corpo.sha) return (this.conflitos++, json({ message: '"sha" wasn\'t supplied' }, 422))
    if ((atual?.sha ?? undefined) !== corpo.sha) return (this.conflitos++, json({ message: 'does not match' }, 409))
    const bytes = Buffer.from(corpo.content, 'base64')
    this.por(caminho, bytes)
    this.commits.push({ caminho, mensagem: corpo.message })
    if (this.perderProximaResposta) {
      this.perderProximaResposta = false
      throw new TypeError('Failed to fetch')
    }
    return json({ content: { sha: GitHubFalso.sha(bytes) } }, atual ? 200 : 201)
  }
}

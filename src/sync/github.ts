import { canonico } from '../nucleo/fusao'

const API = 'https://api.github.com'
export const REPO_PADRAO = 'geladeira-27-dados'

export type CodigoErro =
  | 'token' // 401: inválido, revogado ou expirado
  | 'permissao' // 403/404 sem acesso ao repositório ou sem escrita
  | 'limite' // limite de uso da API
  | 'rede' // offline, timeout ou GitHub fora do ar
  | 'conflito' // 409/422: outro aparelho gravou antes
  | 'formato' // o arquivo remoto não é o que o app conhece
  | 'publico' // o repositório de dados está público

export class ErroSync extends Error {
  readonly codigo: CodigoErro
  readonly esperarMs: number
  constructor(codigo: CodigoErro, mensagem: string, esperarMs = 0) {
    super(mensagem)
    this.name = 'ErroSync'
    this.codigo = codigo
    this.esperarMs = esperarMs
  }
}

export interface Acesso {
  dono: string
  repo: string
  token: string
}

export interface ArquivoRemoto {
  texto: string
  sha: string
}

export const paraBase64 = (texto: string) => bytesParaBase64(new TextEncoder().encode(texto))

export function bytesParaBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export const deBase64 = (b64: string) => new TextDecoder('utf-8', { fatal: true }).decode(base64ParaBytes(b64))

export function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0))
}

export class GitHub {
  private readonly acesso: Acesso
  constructor(acesso: Acesso) {
    this.acesso = acesso
  }

  private get raiz() {
    return `/repos/${encodeURIComponent(this.acesso.dono)}/${encodeURIComponent(this.acesso.repo)}`
  }

  private async pedir(caminho: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
    let r: Response
    try {
      r = await fetch(API + caminho, {
        method: init.method ?? 'GET',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20000),
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.acesso.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      })
    } catch {
      throw new ErroSync('rede', 'Sem resposta do GitHub.')
    }
    if (r.status === 401) throw new ErroSync('token', 'O token foi recusado. Ele pode ter expirado ou sido revogado.')
    if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.has('retry-after')))) {
      const espera = Number(r.headers.get('retry-after')) * 1000
      const volta = Number(r.headers.get('x-ratelimit-reset')) * 1000 - Date.now()
      throw new ErroSync('limite', 'O GitHub pediu uma pausa.', Math.min(3600000, Math.max(60000, espera || volta || 0)))
    }
    if (r.status === 403) throw new ErroSync('permissao', 'O token não tem permissão para esta operação.')
    if (r.status >= 500 || r.status === 408) throw new ErroSync('rede', 'O GitHub está instável agora.')
    return r
  }

  /** null = o repositório responde, mas o arquivo ainda não existe. */
  async ler(caminho: string): Promise<ArquivoRemoto | null> {
    return this.baixar(caminho, deBase64)
  }

  private async baixar<T>(caminho: string, abrir: (b64: string) => T): Promise<{ texto: T; sha: string } | null> {
    const r = await this.pedir(`${this.raiz}/contents/${caminho}`)
    if (r.status === 404) {
      await this.repositorio() // separa "arquivo novo" de "sem acesso ao repositório"
      return null
    }
    if (!r.ok) throw new ErroSync('rede', `Resposta inesperada do GitHub (${r.status}).`)
    try {
      const j = (await r.json()) as { sha: string; content?: string; encoding?: string }
      if (j.encoding === 'base64' && j.content !== undefined) return { texto: abrir(j.content), sha: j.sha }
      // Acima de 1 MB a Contents API não devolve o conteúdo; o blob devolve.
      const b = await this.pedir(`${this.raiz}/git/blobs/${j.sha}`)
      if (!b.ok) throw new ErroSync('rede', `Resposta inesperada do GitHub (${b.status}).`)
      return { texto: abrir(((await b.json()) as { content: string }).content), sha: j.sha }
    } catch (e) {
      if (e instanceof ErroSync) throw e
      throw new ErroSync('formato', `O arquivo ${caminho} não pôde ser lido.`)
    }
  }

  async gravar(caminho: string, texto: string, sha: string | null, mensagem: string): Promise<string> {
    return this.enviar(caminho, paraBase64(texto), sha, mensagem)
  }

  private async enviar(caminho: string, content: string, sha: string | null, mensagem: string): Promise<string> {
    const r = await this.pedir(`${this.raiz}/contents/${caminho}`, {
      method: 'PUT',
      body: { message: mensagem, content, ...(sha ? { sha } : {}) },
    })
    if (r.status === 409 || r.status === 422) throw new ErroSync('conflito', 'Outro aparelho gravou primeiro.')
    if (r.status === 404) throw new ErroSync('permissao', 'O token não consegue gravar neste repositório.')
    if (!r.ok) throw new ErroSync('rede', `Resposta inesperada do GitHub (${r.status}).`)
    const j = (await r.json().catch(() => null)) as { content?: { sha?: string } } | null
    if (!j?.content?.sha) throw new ErroSync('rede', 'O GitHub não confirmou a gravação.')
    return j.content.sha
  }

  async lerFoto(id: string): Promise<ArrayBuffer | null> {
    return (await this.baixar(`fotos/${id}.jpg`, base64ParaBytes))?.texto.buffer ?? null
  }

  /** O nome é um UUID: se o arquivo já existe, um envio anterior deu certo. */
  async gravarFoto(id: string, bytes: ArrayBuffer): Promise<void> {
    try {
      await this.enviar(`fotos/${id}.jpg`, bytesParaBase64(new Uint8Array(bytes)), null, 'foto de rótulo')
    } catch (e) {
      if (!(e instanceof ErroSync) || e.codigo !== 'conflito' || !(await this.lerFoto(id))) throw e
    }
  }

  async repositorio(): Promise<void> {
    const r = await this.pedir(this.raiz)
    if (r.status === 404 || r.status === 301) {
      throw new ErroSync('permissao', `O token não enxerga ${this.acesso.dono}/${this.acesso.repo}.`)
    }
    if (!r.ok) throw new ErroSync('rede', `Resposta inesperada do GitHub (${r.status}).`)
    const j = (await r.json()) as { private?: boolean }
    if (j.private !== true) throw new ErroSync('publico', 'O repositório de dados está público. Torne-o privado antes de sincronizar.')
  }

  /**
   * Testa leitura e escrita de verdade. O blob criado fica solto no Git:
   * não gera commit nem aparece no repositório.
   */
  async testar(): Promise<void> {
    await this.repositorio()
    const r = await this.pedir(`${this.raiz}/git/blobs`, {
      method: 'POST',
      body: { content: 'teste de conexão da Geladeira 27', encoding: 'utf-8' },
    })
    // 409 aqui significa repositório ainda sem o primeiro commit.
    if (r.status === 409) return
    if (r.status !== 201) throw new ErroSync('permissao', 'O token lê o repositório, mas não grava. Ative Contents: Read and write.')
  }
}

/** Um item por linha: o histórico do Git mostra exatamente o que mudou. */
export function serializar(tipo: string, itens: readonly { id: string }[]): string {
  const linhas = [...itens].sort((a, b) => (a.id < b.id ? -1 : 1)).map((i) => `    ${canonico(i)}`)
  return `{\n  "versao": 1,\n  "tipo": ${JSON.stringify(tipo)},\n  "itens": [${linhas.length ? `\n${linhas.join(',\n')}\n  ` : ''}]\n}\n`
}

/** Falha em vez de adivinhar: um arquivo estranho nunca é sobrescrito. */
export function desserializar<T>(texto: string, tipo: string, valido: (v: unknown) => v is T): T[] {
  let j: unknown
  try {
    j = JSON.parse(texto)
  } catch {
    throw new ErroSync('formato', 'O arquivo no GitHub não é um JSON válido. Nada foi sobrescrito.')
  }
  const o = j as { versao?: unknown; tipo?: unknown; itens?: unknown } | null
  if (!o || typeof o.versao !== 'number' || !Array.isArray(o.itens) || o.tipo !== tipo) {
    throw new ErroSync('formato', 'O arquivo no GitHub tem um formato desconhecido. Nada foi sobrescrito.')
  }
  if (o.versao > 1) throw new ErroSync('formato', 'Os dados foram gravados por uma versão mais nova. Atualize o app.')
  if (!o.itens.every(valido)) throw new ErroSync('formato', 'Há um item inválido no arquivo do GitHub. Nada foi sobrescrito.')
  return o.itens
}

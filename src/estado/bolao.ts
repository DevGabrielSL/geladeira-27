import { create } from 'zustand'
import { apagarMeta, gravarMeta, lerMeta, todos } from '../armazem/banco'
import { FIM_BOLAO, resumir, type Placar } from '../nucleo/bolao'
import { anoDe, diaDe } from '../nucleo/tempo'
import { useLoja } from './loja'

/** Endereço do servidor do bolão, definido na publicação. Vazio = recurso desligado. */
export const URL_BOLAO: string = import.meta.env['VITE_URL_BOLAO'] ?? ''

/** A chave prova que este aparelho é este participante. Fica só no IndexedDB. */
interface Vaga {
  id: string
  chave: string
  /** Último resumo confirmado pelo servidor. */
  enviado: string
  enviadoEm: number
}

export class ErroBolao extends Error {
  readonly codigo: string
  constructor(codigo: string, mensagem: string) {
    super(mensagem)
    this.codigo = codigo
  }
}

export interface EstadoBolao {
  pronto: boolean
  dentro: boolean
  convite: string | null
  placar: Placar | null
  falha: string
  /** Um convite acabou de chegar pelo link: a tela deve abrir. */
  chegou: boolean
}

export const useBolao = create<EstadoBolao>(() => ({ pronto: false, dentro: false, convite: null, placar: null, falha: '', chegou: false }))
const mudar = useBolao.setState

async function chamar<T>(metodo: string, caminho: string, vaga: Pick<Vaga, 'id' | 'chave'> | null, corpo?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(URL_BOLAO + caminho, {
      method: metodo,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true, // termina mesmo se o app for fechado logo depois
      signal: AbortSignal.timeout(15000),
      headers: {
        ...(vaga ? { Authorization: `Bearer ${vaga.id}.${vaga.chave}` } : {}),
        ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    })
  } catch {
    throw new ErroBolao('rede', 'Sem resposta do bolão. Seus registros continuam salvos.')
  }
  const j = (await r.json().catch(() => null)) as (T & { codigo?: string; mensagem?: string }) | null
  if (!r.ok || !j) throw new ErroBolao(j?.codigo ?? 'servidor', j?.mensagem ?? 'O servidor do bolão falhou. Tente mais tarde.')
  return j
}

async function guardar(placar: Placar): Promise<void> {
  mudar({ placar, falha: '' })
  await gravarMeta('bolao-placar', placar)
}

async function esquecer(falha = ''): Promise<void> {
  await Promise.all([apagarMeta('bolao'), apagarMeta('bolao-placar'), apagarMeta('bolao-tentativa')])
  mudar({ dentro: false, placar: null, falha })
}

/** Quem foi removido volta à tela de entrada. Outras falhas só avisam. */
async function tratar(e: unknown): Promise<ErroBolao> {
  const erro = e instanceof ErroBolao ? e : new ErroBolao('servidor', 'O bolão falhou. Tente mais tarde.')
  if (erro.codigo === 'fora') await esquecer('Este aparelho não está mais no bolão.')
  else mudar({ falha: erro.message })
  return erro
}

async function comTrava<T>(f: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) return (await navigator.locks.request('geladeira27:bolao', f)) as T
  return f()
}

/**
 * Manda o total atual, não a novidade: repetir não soma duas vezes. Os números
 * saem sempre dos registros reais, então nada do modo de teste entra na disputa.
 */
export async function enviarResumo(sempreLer = false): Promise<void> {
  if (!URL_BOLAO) return
  try {
    await comTrava(async () => {
      const vaga = await lerMeta<Vaga>('bolao')
      if (!vaga) return
      const resumo = resumir(await todos('registros'), anoDe)
      const texto = JSON.stringify(resumo)
      const agora = Date.now()
      const emDia = vaga.enviado === texto && diaDe(new Date(vaga.enviadoEm)) === diaDe(new Date(agora)) && (agora < FIM_BOLAO || vaga.enviadoEm >= FIM_BOLAO)
      if (emDia && !sempreLer) return
      if (emDia) return guardar(await chamar<Placar>('GET', '/placar', vaga))
      const placar = await chamar<Placar>('PUT', '/resumo', vaga, resumo)
      await gravarMeta('bolao', { ...vaga, enviado: texto, enviadoEm: agora } satisfies Vaga)
      await guardar(placar)
    })
  } catch (e) {
    await tratar(e)
  }
}

let relogio: ReturnType<typeof setTimeout> | null = null
function agendar(): void {
  if (relogio) clearTimeout(relogio)
  relogio = setTimeout(() => {
    relogio = null
    void enviarResumo()
  }, 1500)
}

const CODIGO = /^[A-Za-z0-9_-]{16,64}$/

/** Aceita o link inteiro ou só o código. */
export function lerConvite(texto: string): string | null {
  const t = texto.trim()
  const c = /#convite=([^&\s]+)/.exec(t)?.[1] ?? t
  return CODIGO.test(c) ? c : null
}

export const linkDoConvite = (c: string) => `${location.origin}${import.meta.env.BASE_URL}#convite=${c}`

export async function receberConvite(texto: string): Promise<boolean> {
  const convite = lerConvite(texto)
  if (!convite) return false
  await gravarMeta('bolao-convite', convite)
  mudar({ convite, falha: '' })
  return true
}

/** O código vem depois do #, parte que o navegador não envia a nenhum servidor. */
async function conviteDoEndereco(): Promise<void> {
  if (!location.hash.startsWith('#convite=')) return
  const h = location.hash
  history.replaceState(null, '', location.pathname + location.search)
  if (await receberConvite(h)) mudar({ chegou: true })
}

export async function entrar(apelido: string): Promise<void> {
  const convite = useBolao.getState().convite
  if (!convite) throw new ErroBolao('convite', 'Cole o link do convite.')
  // Guardado antes do pedido: se a resposta se perder, tentar de novo ocupa a mesma vaga.
  const tentativa = (await lerMeta<Pick<Vaga, 'id' | 'chave'>>('bolao-tentativa')) ?? {
    id: crypto.randomUUID(),
    chave: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''),
  }
  await gravarMeta('bolao-tentativa', tentativa)
  const placar = await chamar<Placar>('POST', '/entrar', null, { ...tentativa, convite, apelido })
  await gravarMeta('bolao', { ...tentativa, enviado: '', enviadoEm: 0 } satisfies Vaga)
  await apagarMeta('bolao-tentativa')
  mudar({ dentro: true })
  await guardar(placar)
  void navigator.storage?.persist?.().catch(() => false)
  await enviarResumo()
}

async function comoParticipante(metodo: string, caminho: string, corpo?: unknown): Promise<void> {
  const vaga = await lerMeta<Vaga>('bolao')
  if (!vaga) return
  try {
    const r = await chamar<Placar>(metodo, caminho, vaga, corpo)
    if (caminho === '/eu') await esquecer()
    else await guardar(r)
  } catch (e) {
    throw await tratar(e)
  }
}

export const palpitar = (palpite: number) => comoParticipante('PUT', '/palpite', { palpite })
export const remover = (id: string) => comoParticipante('DELETE', `/participantes/${id}`)
export const sair = () => comoParticipante('DELETE', '/eu')

export async function iniciarBolao(): Promise<void> {
  if (!URL_BOLAO) return
  const [vaga, convite, placar] = await Promise.all([lerMeta<Vaga>('bolao'), lerMeta<string>('bolao-convite'), lerMeta<Placar>('bolao-placar')])
  mudar({ pronto: true, dentro: Boolean(vaga), convite: convite ?? null, placar: placar ?? null })
  await conviteDoEndereco()
  window.addEventListener('hashchange', () => void conviteDoEndereco())
  window.addEventListener('online', () => void enviarResumo())
  window.addEventListener('focus', () => void enviarResumo())
  document.addEventListener('visibilitychange', () => {
    // Ao sair do app, não espera a pausa: manda o que faltar.
    if (document.visibilityState === 'visible' || relogio) void enviarResumo()
  })
  useLoja.subscribe((s, a) => {
    if (s.registros !== a.registros && useBolao.getState().dentro) agendar()
  })
  void enviarResumo()
}

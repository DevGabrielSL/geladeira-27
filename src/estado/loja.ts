import { create } from 'zustand'
import { alterar, apagarFotoLocal, apagarMeta, gravar, gravarFoto, gravarMeta, lerFoto, lerMeta, todos, type Loja } from '../armazem/banco'
import { aplicarCopia, lerCopia } from '../armazem/copia'
import { decodificar, guardarFoto, temFoto } from '../cena/fotos'
import { cafeinaPara, favoritos } from '../nucleo/catalogo'
import { proximaVersao } from '../nucleo/fusao'
import { ANO_INICIAL, anoDe, ateMeiaNoite, diaDe, isoSaoPaulo } from '../nucleo/tempo'
import type { Foto, Modo, Produto, Recipiente, Registro } from '../nucleo/tipos'
import { GitHub, type Acesso } from '../sync/github'
import { Motor, type EstadoSync } from '../sync/motor'

export const JANELA_DESFAZER = 8000

export interface Lote {
  ids: string[]
  modo: Modo
  ate: number
  texto: string
}

export interface PedidoRegistro {
  produto: Produto
  recipiente: Recipiente
  ml?: number
  quantidade?: number
  preco?: number | null
  nota?: string
  consumidoEm?: Date
}

/** Animações escutam isto. Elas acontecem depois da gravação e nunca a atrasam. */
export type Evento = { tipo: 'registrou'; recipiente: Recipiente; produtoId: string; n: number } | { tipo: 'desfez'; n: number }

export interface Conexao {
  dono: string
  repo: string
  validade: string | null
}

export interface Estado {
  pronto: boolean
  falha: string | null
  modo: Modo
  testeManual: boolean
  registros: Registro[]
  produtos: Produto[]
  foco: string | null
  sync: EstadoSync
  sincronizadoEm: number | null
  conexao: Conexao | null
  lotes: Lote[]
  hoje: string
  dispositivo: string
  evento: Evento | null
  /** Sobe a cada foto decodificada: quem desenha latas redesenha. */
  fotosProntas: number
}

export const useLoja = create<Estado>(() => ({
  pronto: false,
  falha: null,
  modo: 'teste',
  testeManual: false,
  registros: [],
  produtos: [],
  foco: null,
  sync: { fase: 'local' },
  sincronizadoEm: null,
  conexao: null,
  lotes: [],
  hoje: diaDe(),
  dispositivo: '',
  evento: null,
  fotosProntas: 0,
}))

const ler = useLoja.getState
const mudar = useLoja.setState

/** Antes de 01/01/2027 tudo é teste. O modo é decidido no instante do toque. */
export function modoEm(instante: Date, testeManual: boolean): Modo {
  return testeManual || anoDe(instante) < ANO_INICIAL ? 'teste' : 'real'
}

export const lojaDo = (m: Modo): 'registros' | 'registros_teste' => (m === 'real' ? 'registros' : 'registros_teste')

let canal: BroadcastChannel | null = null
let sequencia = 0
const avisar = (loja: Loja | 'conexao') => canal?.postMessage(loja)

export const motor = new Motor({
  aoMudarEstado: (sync) => mudar(sync.fase === 'sincronizado' ? { sync, sincronizadoEm: sync.em } : { sync }),
  aoMudarDados: (loja) => {
    void recarregar(loja)
    avisar(loja)
  },
})

async function recarregar(loja: Loja): Promise<void> {
  if (loja === 'produtos') {
    mudar({ produtos: await todos('produtos') })
    void prepararFotos()
  } else if (loja === lojaDo(ler().modo)) {
    const registros = await todos(loja)
    if (loja === lojaDo(ler().modo)) mudar({ registros })
  }
}

/** Uma foto ausente ou estragada não atrapalha: a lata fica com o rótulo desenhado. */
async function prepararFotos(): Promise<void> {
  for (const { foto, arquivadoEm } of ler().produtos) {
    if (!foto || arquivadoEm || temFoto(foto)) continue
    try {
      const f = await lerFoto(foto)
      if (!f) continue
      guardarFoto(foto, await decodificar(f.bytes))
      mudar((s) => ({ fotosProntas: s.fotosProntas + 1 }))
    } catch {
      continue
    }
  }
}

async function ajustarModo(): Promise<void> {
  const modo = modoEm(new Date(), ler().testeManual)
  const hoje = diaDe()
  if (hoje !== ler().hoje) mudar({ hoje })
  if (modo !== ler().modo) {
    mudar({ modo, registros: [] })
    await recarregar(lojaDo(modo))
  }
}

function nomeAparelho(): string {
  const ua = navigator.userAgent
  const tipo = /Android/i.test(ua) ? 'android' : /Windows/i.test(ua) ? 'windows' : 'aparelho'
  return `${tipo}-${crypto.randomUUID().slice(0, 4)}`
}

let ligado: Promise<void> | null = null

export function iniciar(): Promise<void> {
  ligado ??= ligar()
  return ligado
}

async function ligar(): Promise<void> {
  try {
    const [testeManual, foco, acesso, validade, salvo] = await Promise.all([
      lerMeta<boolean>('testeManual'),
      lerMeta<string>('foco'),
      lerMeta<Acesso>('acesso'),
      lerMeta<string>('validade'),
      lerMeta<string>('dispositivo'),
    ])
    const dispositivo = salvo ?? nomeAparelho()
    if (!salvo) await gravarMeta('dispositivo', dispositivo)
    const modo = modoEm(new Date(), testeManual === true)
    const [registros, produtos] = await Promise.all([todos(lojaDo(modo)), todos('produtos')])
    mudar({
      pronto: true,
      modo,
      testeManual: testeManual === true,
      registros,
      produtos,
      foco: foco ?? favoritos(produtos)[0]?.id ?? produtos[0]?.id ?? null,
      dispositivo,
      hoje: diaDe(),
      conexao: acesso ? { dono: acesso.dono, repo: acesso.repo, validade: validade ?? null } : null,
    })
  } catch {
    mudar({ falha: 'O armazenamento deste navegador não abriu. Feche outras abas do app e tente de novo.' })
    ligado = null
    return
  }

  void prepararFotos()

  if (typeof BroadcastChannel !== 'undefined') {
    canal = new BroadcastChannel('geladeira27')
    canal.onmessage = (e: MessageEvent<Loja | 'conexao'>) => {
      if (e.data === 'conexao') void recarregarConexao()
      else void recarregar(e.data)
    }
  }
  const virar = () =>
    setTimeout(() => {
      void ajustarModo()
      virar()
    }, ateMeiaNoite() + 50)
  virar()

  const retomar = () => {
    void ajustarModo()
    void motor.sincronizar()
  }
  window.addEventListener('online', retomar)
  window.addEventListener('focus', retomar)
  window.addEventListener('offline', retomar)
  document.addEventListener('visibilitychange', () => {
    // Ao sair, tenta enviar logo; se não der, a fila continua no aparelho.
    if (document.visibilityState === 'visible') retomar()
    else if (ler().sync.fase === 'pendente') void motor.sincronizar()
  })
  void motor.sincronizar()
}

function depoisDeGravar(loja: Loja): void {
  avisar(loja)
  if (ler().conexao) {
    const q = ler().sync
    if (q.fase !== 'sincronizando') {
      mudar({ sync: { fase: 'pendente', quantos: q.fase === 'pendente' ? q.quantos + 1 : 1, offline: !navigator.onLine } })
    }
    motor.agendar()
  }
}

/**
 * Cada chamada é um gesto: gera ids próprios, grava no disco e só então muda a
 * tela. Se a gravação falhar, a promessa rejeita e nada aparece como salvo.
 */
export async function registrar(p: PedidoRegistro): Promise<Registro[]> {
  const agora = new Date()
  const quando = p.consumidoEm ?? agora
  const modo = modoEm(agora, ler().testeManual)
  if (quando.getTime() > agora.getTime() + 60000) throw new Error('A data não pode ficar no futuro.')
  if (modo === 'real' && anoDe(quando) < ANO_INICIAL) throw new Error('A contagem começa em 1º de janeiro de 2027.')
  const ml = p.ml ?? p.produto.mlPadrao
  const quantidade = Math.max(1, Math.min(24, Math.round(p.quantidade ?? 1)))
  const versao = agora.toISOString()
  const novos: Registro[] = Array.from({ length: quantidade }, () => ({
    id: crypto.randomUUID(),
    produtoId: p.produto.id,
    recipiente: p.recipiente,
    ml,
    cafeinaMg: cafeinaPara(p.produto, ml),
    preco: p.preco ?? null,
    consumidoEm: isoSaoPaulo(quando),
    criadoEm: versao,
    atualizadoEm: versao,
    excluidoEm: null,
    dispositivo: ler().dispositivo,
    nota: p.nota?.trim() ?? '',
  }))
  const loja = lojaDo(modo)
  await gravar(loja, novos)
  if (modo !== ler().modo) await ajustarModo()
  const nome = `${p.produto.marca} ${p.produto.nome}`
  const lote: Lote = {
    ids: novos.map((n) => n.id),
    modo,
    ate: Date.now() + JANELA_DESFAZER,
    texto: quantidade > 1 ? `${quantidade} × ${nome}` : nome,
  }
  mudar((s) => {
    const existentes = new Set(s.registros.map((r) => r.id))
    return {
      registros: [...s.registros, ...novos.filter((n) => !existentes.has(n.id))],
      lotes: [...s.lotes.filter((l) => l.ate > Date.now()), lote],
      foco: p.produto.id,
      evento: { tipo: 'registrou', recipiente: p.recipiente, produtoId: p.produto.id, n: ++sequencia },
    }
  })
  depoisDeGravar(loja)
  void gravarMeta('foco', p.produto.id).catch(() => undefined)
  void navigator.storage?.persist?.().catch(() => false)
  return novos
}

async function marcarExcluido(modo: Modo, ids: readonly string[]): Promise<void> {
  const loja = lojaDo(modo)
  const mudados: Registro[] = []
  for (const id of ids) {
    const r = await alterar(loja, id, (a) => {
      if (a.excluidoEm) return a
      const v = proximaVersao(a.atualizadoEm)
      return { ...a, excluidoEm: v, atualizadoEm: v }
    })
    if (r) mudados.push(r)
  }
  if (modo === ler().modo) trocar(mudados)
  depoisDeGravar(loja)
}

function trocar(mudados: readonly Registro[]): void {
  const m = new Map(mudados.map((r) => [r.id, r]))
  mudar((s) => ({ registros: s.registros.map((r) => m.get(r.id) ?? r) }))
}

/** Desfaz o gesto mais recente ainda dentro da janela de 8 segundos. */
export async function desfazer(): Promise<boolean> {
  const lote = ler().lotes.filter((l) => l.ate > Date.now()).at(-1)
  if (!lote) return false
  mudar((s) => ({ lotes: s.lotes.filter((l) => l !== lote) }))
  await marcarExcluido(lote.modo, lote.ids)
  mudar({ evento: { tipo: 'desfez', n: ++sequencia } })
  return true
}

export function limparLotes(): void {
  const vivos = ler().lotes.filter((l) => l.ate > Date.now())
  if (vivos.length !== ler().lotes.length) mudar({ lotes: vivos })
}

export const excluir = (id: string) => marcarExcluido(ler().modo, [id])

/** Exclusão é definitiva entre aparelhos; restaurar cria um registro novo. */
export async function restaurar(id: string): Promise<void> {
  const r = ler().registros.find((x) => x.id === id)
  if (!r) return
  const v = new Date().toISOString()
  const novo: Registro = { ...r, id: crypto.randomUUID(), criadoEm: v, atualizadoEm: v, excluidoEm: null }
  const { modo } = ler()
  await gravar(lojaDo(modo), [novo])
  mudar((s) => ({ registros: [...s.registros, novo] }))
  depoisDeGravar(lojaDo(modo))
}

export type Edicao = Partial<Pick<Registro, 'recipiente' | 'ml' | 'cafeinaMg' | 'preco' | 'nota' | 'consumidoEm' | 'produtoId'>>

export async function editar(id: string, e: Edicao): Promise<void> {
  const { modo } = ler()
  if (e.consumidoEm && Date.parse(e.consumidoEm) > Date.now() + 60000) throw new Error('A data não pode ficar no futuro.')
  const r = await alterar(lojaDo(modo), id, (a) => {
    // Cada ano tem seu arquivo: mudar de ano deixaria uma cópia no arquivo antigo.
    if (modo === 'real' && e.consumidoEm && anoDe(e.consumidoEm) !== anoDe(a.consumidoEm)) {
      throw new Error('A data precisa continuar no mesmo ano.')
    }
    return { ...a, ...e, atualizadoEm: proximaVersao(a.atualizadoEm) }
  })
  if (r) trocar([r])
  depoisDeGravar(lojaDo(modo))
}

export type DadosProduto = Pick<Produto, 'marca' | 'nome' | 'colecao' | 'paleta' | 'mlPadrao' | 'cafeinaPor100ml' | 'confirmarRotulo' | 'foto'>

/** A foto entra no disco antes do produto que aponta para ela. */
export async function criarProduto(d: DadosProduto, nova?: Foto | null): Promise<Produto> {
  if (nova) await gravarFoto(nova)
  const v = new Date().toISOString()
  const p: Produto = { ...d, id: crypto.randomUUID(), favoritoEm: null, arquivadoEm: null, criadoEm: v, atualizadoEm: v, excluidoEm: null }
  await gravar('produtos', [p])
  mudar((s) => ({ produtos: [...s.produtos, p] }))
  depoisDeGravar('produtos')
  return p
}

export async function editarProduto(id: string, d: Partial<DadosProduto & Pick<Produto, 'favoritoEm' | 'arquivadoEm'>>, nova?: Foto | null): Promise<void> {
  if (nova) await gravarFoto(nova)
  const antiga = ler().produtos.find((x) => x.id === id)?.foto
  const p = await alterar('produtos', id, (a) => ({ ...a, ...d, atualizadoEm: proximaVersao(a.atualizadoEm) }))
  if (p) mudar((s) => ({ produtos: s.produtos.map((x) => (x.id === id ? p : x)) }))
  if (p && antiga && p.foto !== antiga) await apagarFotoLocal(antiga)
  if (nova) void navigator.storage?.persist?.().catch(() => false)
  void prepararFotos()
  depoisDeGravar('produtos')
}

/** Põe um sabor da vitrine na geladeira, ou traz de volta o que foi arquivado. */
export async function porNaGeladeira(modelo: Produto): Promise<void> {
  const atual = ler().produtos.find((p) => p.id === modelo.id)
  if (atual) return editarProduto(modelo.id, { arquivadoEm: null })
  await gravar('produtos', [modelo])
  mudar((s) => ({ produtos: [...s.produtos, modelo] }))
  depoisDeGravar('produtos')
}

export function focar(id: string): void {
  if (ler().foco === id) return
  mudar({ foco: id })
  void gravarMeta('foco', id).catch(() => undefined)
}

export async function usarTeste(testeManual: boolean): Promise<void> {
  await gravarMeta('testeManual', testeManual)
  mudar({ testeManual })
  await ajustarModo()
}

export async function restaurarCopia(texto: string): Promise<{ registros: number; fotos: number }> {
  const r = await aplicarCopia(lerCopia(texto))
  for (const loja of ['produtos', lojaDo(ler().modo)] as const) {
    await recarregar(loja)
    avisar(loja)
  }
  void navigator.storage?.persist?.().catch(() => false)
  void motor.sincronizar()
  return r
}

async function recarregarConexao(): Promise<void> {
  const [a, validade] = await Promise.all([lerMeta<Acesso>('acesso'), lerMeta<string>('validade')])
  mudar({ conexao: a ? { dono: a.dono, repo: a.repo, validade: validade ?? null } : null })
  void motor.sincronizar()
}

/** Só guarda o token depois de provar que ele lê e grava no repositório privado. */
export async function conectar(acesso: Acesso, validade: string | null): Promise<void> {
  await new GitHub(acesso).testar()
  await gravarMeta('acesso', acesso)
  await gravarMeta('validade', validade)
  mudar({ conexao: { dono: acesso.dono, repo: acesso.repo, validade } })
  avisar('conexao')
  void motor.sincronizar()
}

export async function testarConexao(): Promise<void> {
  const a = await lerMeta<Acesso>('acesso')
  if (!a) throw new Error('Nenhum token neste aparelho.')
  await new GitHub(a).testar()
}

export async function apagarToken(): Promise<void> {
  await apagarMeta('acesso')
  await apagarMeta('validade')
  motor.parar()
  mudar({ conexao: null, sync: { fase: 'local' }, sincronizadoEm: null })
  avisar('conexao')
}

export async function renomearAparelho(nome: string): Promise<void> {
  const dispositivo = nome.trim().slice(0, 30) || ler().dispositivo
  await gravarMeta('dispositivo', dispositivo)
  mudar({ dispositivo })
}

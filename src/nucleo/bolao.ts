/** Regras do bolão. O app e o servidor usam este mesmo arquivo. */
import type { Registro } from './tipos'

export const ANO_BOLAO = 2027
/** Fim de 31/01/2027 e fim de 31/12/2027, em São Paulo. */
export const PRAZO_PALPITE = Date.parse('2027-02-01T00:00:00-03:00')
export const FIM_BOLAO = Date.parse('2028-01-01T00:00:00-03:00')
export const PALPITE_MAXIMO = 3000
export const APELIDO_MAXIMO = 20

/** Tudo o que sai do aparelho sobre o consumo. */
export interface Resumo {
  latas: number
  copos: number
  ml: number
}

export interface Participante extends Resumo {
  id: string
  apelido: string
  dono: boolean
  eu: boolean
  /** null também quando o palpite existe, mas ainda é segredo. */
  palpite: number | null
  temPalpite: boolean
  enviadoEm: string | null
}

export interface Placar {
  agora: string
  participantes: Participante[]
}

export function resumir(registros: readonly Registro[], anoDe: (iso: string) => number): Resumo {
  const r: Resumo = { latas: 0, copos: 0, ml: 0 }
  for (const x of registros) {
    if (x.excluidoEm || anoDe(x.consumidoEm) !== ANO_BOLAO) continue
    if (x.recipiente === 'lata') r.latas++
    else r.copos++
    r.ml += x.ml
  }
  r.ml = Math.round(r.ml)
  return r
}

export const totalDe = (p: Resumo) => p.latas + p.copos

export type Situacao = 'sem-palpite' | 'secreto' | 'dentro' | 'passou'

export function situacaoDe(p: Participante): Situacao {
  if (p.palpite === null) return p.temPalpite ? 'secreto' : 'sem-palpite'
  return totalDe(p) > p.palpite ? 'passou' : 'dentro'
}

export interface Classificado extends Participante {
  situacao: Situacao
  /** Só existe depois que o ano acaba. Empates dividem a posição. */
  posicao: number | null
}

/**
 * Durante o ano a ordem é alfabética, de propósito: ordenar por proximidade do
 * palpite colocaria na frente quem bebe mais.
 */
export function classificar(placar: Placar): { lista: Classificado[]; acabou: boolean; faltaEnviar: string[] } {
  const acabou = Date.parse(placar.agora) >= FIM_BOLAO
  const base = placar.participantes
    .map((p): Classificado => ({ ...p, situacao: situacaoDe(p), posicao: null }))
    .sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt-BR'))
  if (!acabou) return { lista: base, acabou, faltaEnviar: [] }
  const distancia = (p: Classificado) => (p.situacao === 'dentro' ? p.palpite! - totalDe(p) : Infinity)
  const lista = [...base].sort((a, b) => (distancia(a) === distancia(b) ? 0 : distancia(a) - distancia(b)))
  for (const p of lista) if (p.situacao === 'dentro') p.posicao = 1 + lista.filter((q) => distancia(q) < distancia(p)).length
  return {
    lista,
    acabou,
    faltaEnviar: lista.filter((p) => p.temPalpite && (!p.enviadoEm || Date.parse(p.enviadoEm) < FIM_BOLAO)).map((p) => p.apelido),
  }
}

/** Apelidos iguais só com maiúsculas, acentos ou espaços diferentes confundem o placar. */
export const apelidoUnico = (t: string) => t.normalize('NFKD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase()

export function limparApelido(t: string): string | null {
  // Fora caracteres invisíveis e de controle, que imitam outro apelido.
  const s = t.normalize('NFC').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim()
  return s.length >= 2 && [...s].length <= APELIDO_MAXIMO && /[\p{L}\p{N}]/u.test(s) ? s : null
}

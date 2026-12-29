import type { Sincronizavel } from './tipos'

/** JSON com chaves ordenadas: o mesmo conteúdo produz sempre o mesmo texto. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(',')}}`
  }
  return JSON.stringify(v ?? null)
}

/**
 * Escolhe entre duas versões do mesmo id. É o máximo de uma ordem total
 * (excluído, atualizadoEm, conteúdo), então a ordem dos aparelhos não importa
 * e repetir a fusão não muda nada. Exclusão sempre vence: uma edição feita
 * offline em outro aparelho não ressuscita o que foi apagado.
 */
export function vencedor<T extends Sincronizavel>(a: T, b: T): T {
  if (Boolean(a.excluidoEm) !== Boolean(b.excluidoEm)) return a.excluidoEm ? a : b
  const ta = Date.parse(a.atualizadoEm)
  const tb = Date.parse(b.atualizadoEm)
  if (ta !== tb) return ta > tb ? a : b
  return canonico(a) >= canonico(b) ? a : b
}

export function fundir<T extends Sincronizavel>(...listas: readonly (readonly T[])[]): T[] {
  const porId = new Map<string, T>()
  for (const lista of listas) {
    for (const item of lista) {
      const atual = porId.get(item.id)
      porId.set(item.id, atual ? vencedor(atual, item) : item)
    }
  }
  return [...porId.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

export function iguais<T extends Sincronizavel>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false
  const mapa = new Map(b.map((x) => [x.id, canonico(x)]))
  return a.every((x) => mapa.get(x.id) === canonico(x))
}

/** Próxima versão: nunca anda para trás, mesmo com o relógio do aparelho atrasado. */
export function proximaVersao(anterior?: string, agora: number = Date.now()): string {
  const base = anterior ? Date.parse(anterior) + 1 : 0
  return new Date(Math.max(agora, base)).toISOString()
}

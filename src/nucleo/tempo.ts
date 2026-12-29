/**
 * "Hoje" e "2027" seguem America/Sao_Paulo, qualquer que seja o fuso do aparelho.
 * O deslocamento vem do Intl, para continuar certo se o horário de verão voltar.
 */
export const FUSO = 'America/Sao_Paulo'
export const ANO_INICIAL = 2027

const partes = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

const dois = (n: number) => String(n).padStart(2, '0')

function relogio(instante: Date) {
  const p: Record<string, number> = {}
  for (const { type, value } of partes.formatToParts(instante)) {
    if (type !== 'literal') p[type] = Number(value)
  }
  return {
    ano: p['year'] ?? 0,
    mes: p['month'] ?? 0,
    dia: p['day'] ?? 0,
    hora: p['hour'] ?? 0,
    minuto: p['minute'] ?? 0,
    segundo: p['second'] ?? 0,
  }
}

/** Minutos de diferença entre São Paulo e UTC naquele instante (hoje, -180). */
function deslocamento(instante: Date): number {
  const r = relogio(instante)
  const comoUtc = Date.UTC(r.ano, r.mes - 1, r.dia, r.hora, r.minuto, r.segundo)
  return Math.round((comoUtc - Math.floor(instante.getTime() / 1000) * 1000) / 60000)
}

export function isoSaoPaulo(instante: Date = new Date()): string {
  const d = deslocamento(instante)
  const local = new Date(instante.getTime() + d * 60000).toISOString().slice(0, -1)
  const abs = Math.abs(d)
  return `${local}${d < 0 ? '-' : '+'}${dois(Math.floor(abs / 60))}:${dois(abs % 60)}`
}

/** Chave do dia em São Paulo: "2027-01-01". */
export function diaDe(instante: Date | string = new Date()): string {
  const r = relogio(typeof instante === 'string' ? new Date(instante) : instante)
  return `${r.ano}-${dois(r.mes)}-${dois(r.dia)}`
}

export function anoDe(instante: Date | string = new Date()): number {
  return Number(diaDe(instante).slice(0, 4))
}

export function horaDe(instante: Date | string = new Date()): number {
  return relogio(typeof instante === 'string' ? new Date(instante) : instante).hora
}

/** Converte o valor de <input type="datetime-local"> lido como horário de São Paulo. */
export function deCampoLocal(valor: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(valor)
  if (!m) return null
  const utc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0))
  if (Number.isNaN(utc)) return null
  // Duas passadas resolvem instantes perto de uma mudança de deslocamento.
  let instante = new Date(utc - deslocamento(new Date(utc)) * 60000)
  instante = new Date(utc - deslocamento(instante) * 60000)
  return instante
}

export function paraCampoLocal(instante: Date | string): string {
  return isoSaoPaulo(typeof instante === 'string' ? new Date(instante) : instante).slice(0, 16)
}

/** Milissegundos até a próxima meia-noite de São Paulo. */
export function ateMeiaNoite(agora: Date = new Date()): number {
  const [a, m, d] = diaDe(agora).split('-').map(Number) as [number, number, number]
  const amanha = new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
  const alvo = deCampoLocal(`${amanha}T00:00`)
  return Math.max(1, (alvo?.getTime() ?? agora.getTime() + 60000) - agora.getTime())
}

const fmtHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' })
const fmtDia = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long', day: 'numeric', month: 'long' })

export const textoHora = (i: Date | string) => fmtHora.format(typeof i === 'string' ? new Date(i) : i)

export function textoDia(i: Date | string): string {
  const instante = typeof i === 'string' ? new Date(i) : i
  const dia = diaDe(instante)
  if (dia === diaDe()) return 'Hoje'
  if (dia === diaDe(new Date(Date.now() - 86400000))) return 'Ontem'
  const t = fmtDia.format(instante)
  return t.charAt(0).toUpperCase() + t.slice(1)
}

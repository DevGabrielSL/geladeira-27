import { create } from 'zustand'
import { horaDe } from '../nucleo/tempo'

/** Só aparência fica no localStorage, com prefixo exclusivo. Token e registros, nunca. */
const CHAVE = 'geladeira27:aparencia'

export type Qualidade = 'alta' | 'media' | 'baixa' | '2d'
export type Luz = 'auto' | 'dia' | 'noite'

interface Preferencias {
  luz: Luz
  qualidade: 'auto' | Qualidade
  medida: Qualidade | null
  som: boolean
}

const padrao: Preferencias = { luz: 'auto', qualidade: 'auto', medida: null, som: false }

function carregar(): Preferencias {
  try {
    return { ...padrao, ...(JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Preferencias>) }
  } catch {
    return padrao
  }
}

export const usePreferencias = create<Preferencias>(() => carregar())

export function preferir(p: Partial<Preferencias>): void {
  usePreferencias.setState(p)
  try {
    localStorage.setItem(CHAVE, JSON.stringify(usePreferencias.getState()))
  } catch {
    /* sem espaço: a preferência vale só nesta visita */
  }
}

export const ehNoite = (luz: Luz) => (luz === 'auto' ? horaDe() >= 18 || horaDe() < 6 : luz === 'noite')

export const menosMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches

let webgl: boolean | null = null
function temWebGL(): boolean {
  if (webgl === null) {
    try {
      const g = document.createElement('canvas').getContext('webgl2')
      webgl = g !== null
      g?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      webgl = false
    }
  }
  return webgl
}

export function qualidadeAtual(p: Preferencias): Qualidade {
  if (!temWebGL()) return '2d'
  if (p.qualidade !== 'auto') return p.qualidade
  if (p.medida) return p.medida
  const memoria = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  if (memoria <= 2 || navigator.hardwareConcurrency <= 4) return 'baixa'
  return memoria >= 8 && navigator.hardwareConcurrency >= 8 ? 'alta' : 'media'
}

/** Rebaixa um nível quando a animação real não chega a 30 quadros por segundo. */
export function relatarQuadros(mediaMs: number, atual: Qualidade): void {
  const p = usePreferencias.getState()
  if (p.qualidade !== 'auto' || mediaMs < 34) return
  preferir({ medida: atual === 'alta' ? 'media' : 'baixa' })
}

let audio: AudioContext | null = null
/** Estalo e gás sintetizados: nenhum arquivo de áudio para baixar. */
export function somDeAbrir(): void {
  if (!usePreferencias.getState().som) return
  audio ??= new AudioContext()
  const a = audio
  void a.resume()
  const t = a.currentTime
  const n = a.sampleRate * 0.7
  const buf = a.createBuffer(1, n, a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  const toque = (freq: number, q: number, ganho: number, ini: number, dur: number) => {
    const f = a.createBufferSource()
    f.buffer = buf
    const filtro = a.createBiquadFilter()
    filtro.type = 'bandpass'
    filtro.frequency.value = freq
    filtro.Q.value = q
    const g = a.createGain()
    g.gain.setValueAtTime(ganho, t + ini)
    g.gain.exponentialRampToValueAtTime(0.0001, t + ini + dur)
    f.connect(filtro).connect(g).connect(a.destination)
    f.start(t + ini)
    f.stop(t + ini + dur)
  }
  toque(2100, 5, 1.4, 0, 0.05)
  toque(900, 3, 1, 0.012, 0.07)
  toque(6400, 0.8, 0.32, 0.03, 0.6)
}

export const vibrar = (p: number | number[]) => {
  if (!menosMovimento()) navigator.vibrate?.(p)
}

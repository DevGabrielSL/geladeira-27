import { CORPO } from '../src/cena/recorte'
import { alinhar, costurar, type Rotulo, type Vista } from '../src/cena/volta'

/**
 * Fotógrafo de mentira: calcula, raio por raio, o que uma câmera veria de uma lata
 * inventada. Não usa nenhuma conta do programa testado, então serve de gabarito.
 * As medidas são em raios da lata.
 */
export type Arte = (u: number, v: number) => [number, number, number]
const ALTO = CORPO.altura / (CORPO.largura / 2)

export interface Clique {
  /** Ângulo do rótulo virado para a câmera, em graus. */
  frente: number
  distancia: number
  acima?: number
  /** Celular inclinado para baixo, em graus. */
  mira?: number
  /** Curva deixada na moldura. Sem isto, é a exata. */
  curva?: number
  /** Multiplica a luz da foto. */
  exposicao?: [number, number, number]
  /** Luz vinda da esquerda: 0 a 1. */
  deLado?: number
  ruido?: number
  /** Erros de quem encaixa a moldura: em pixels, fração e radianos. */
  erro?: { x?: number; y?: number; largura?: number; giro?: number }
}

export function fotografar(arte: Arte, c: Clique): Vista {
  const [largura, altura] = [900, 1560]
  const f = 330 * c.distancia // a lata ocupa uns 660 px
  const dados = new Uint8ClampedArray(largura * altura * 4)
  const acima = c.acima ?? 0
  const mira = ((c.mira ?? 0) * Math.PI) / 180
  const [cos, sen] = [Math.cos(mira), Math.sin(mira)]
  // Quem fotografa um pouco de cima ainda deixa a lata no meio do quadro.
  const zMeio = acima * sen + c.distancia * cos
  const [cx, cy] = [430, 780 - (f * (acima * cos - c.distancia * sen)) / zMeio]
  let s = 1
  const acaso = () => ((s = (s * 48271) % 2147483647) / 2147483647 + (s = (s * 48271) % 2147483647) / 2147483647 - 1) * (c.ruido ?? 0)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const o = (y * largura + x) * 4
      dados[o + 3] = 255
      const cor = [0, 0, 0]
      // Quatro raios por pixel, como o borrão natural de uma lente.
      for (const [ax, ay] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const dx = (x + ax - cx) / f
        const dv = (y + ay - cy) / f
        // Câmera em (0, -acima, D), inclinada; cilindro de raio 1 no eixo y.
        const dy = dv * cos + sen
        const dz = cos - dv * sen
        const a = dx * dx + dz * dz
        const b = -2 * c.distancia * dz
        const q = c.distancia ** 2 - 1
        const delta = b * b - 4 * a * q
        let p: [number, number, number] = [214, 210, 202]
        if (delta > 0) {
          const t = (-b - Math.sqrt(delta)) / (2 * a)
          const ang = Math.atan2(dx * t, c.distancia - dz * t)
          const v = (-acima + dy * t) / ALTO + 0.5
          if (v > 0 && v < 1) {
            const u = c.frente / 360 + ang / (2 * Math.PI)
            const luz = 1 - (c.deLado ?? 0) * (0.35 * Math.sin(ang) + 0.4 * (1 - Math.cos(ang)))
            p = arte(u - Math.floor(u), v).map((k, i) => k * luz * (c.exposicao?.[i] ?? 1)) as typeof p
          } else if (v > -0.12 && v < 1.09) p = [150, 158, 164] // tampa e fundo de metal
        }
        for (let i = 0; i < 3; i++) cor[i]! += p[i]! / 4
      }
      for (let i = 0; i < 3; i++) dados[o + i] = cor[i]! + acaso()
    }
  }
  // Silhueta e centro verdadeiros, vistos por alguém que encaixa a moldura.
  const k = 1 / c.distancia
  const zBorda = c.distancia - k
  const borda = (f * (acima * cos - zBorda * sen)) / (acima * sen + zBorda * cos)
  return {
    dados,
    largura,
    altura,
    ajuste: {
      x: cx + (c.erro?.x ?? 0),
      y: cy + borda + (c.erro?.y ?? 0),
      largura: ((2 * f) / Math.sqrt(c.distancia ** 2 - 1)) * (c.distancia / zMeio) * (1 + (c.erro?.largura ?? 0)),
      giro: c.erro?.giro ?? 0,
      curva: c.curva ?? (acima * k) / (1 - k * k),
    },
  }
}

const acaso = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}
/** Arte cheia de letras, faixas e manchas, sem repetição ao redor da lata. */
export const colorida: Arte = (u, v) => {
  const [cu, cv] = [Math.floor(u * 72), Math.floor(v * 44)]
  const base: [number, number, number] = [40 + 150 * acaso(Math.floor(u * 9), 1), 40 + 120 * acaso(Math.floor(u * 9), 2), 60 + 150 * acaso(Math.floor(v * 5), 3)]
  return acaso(cu, cv) > 0.72 ? [235, 235, 228] : base
}
/** Quase toda preta, com uma marca na frente e outra atrás: o caso difícil da Monster. */
export const preta: Arte = (u, v) => {
  const frente = Math.abs(u - 0.5) > 0.36 && acaso(Math.floor(u * 60), 4) > 0.45 && v > 0.2 && v < 0.62
  const miudo = v > 0.7 && v < 0.9 && acaso(Math.floor(u * 150), Math.floor(v * 90)) > 0.6
  return frente ? [110, 214, 40] : miudo ? [170, 172, 170] : [18, 19, 18]
}

/** O rótulo começa com a frente no meio; a arte tem a frente em u = 0. */
export function erroMedio(r: Rotulo, arte: Arte): { cor: number; mm: number } {
  const amostra = (dx: number) => {
    let [soma, n] = [0, 0]
    for (let y = 20; y < r.altura - 20; y += 5) {
      for (let x = 0; x < r.largura; x += 3) {
        const u = (x + 0.5 + dx) / r.largura + 0.5
        const p = arte(u - Math.floor(u), (y + 0.5) / r.altura)
        const i = (y * r.largura + x) * 4
        for (let c = 0; c < 3; c++) soma += Math.abs(p[c]! - r.dados[i + c]!)
        n += 3
      }
    }
    return soma / n
  }
  const desvios = Array.from({ length: 41 }, (_, i) => (i - 20) / 2)
  const notas = desvios.map(amostra)
  const melhor = desvios[notas.indexOf(Math.min(...notas))]!
  return { cor: amostra(0), mm: (Math.abs(melhor) / r.largura) * Math.PI * 66 }
}

export async function montar(arte: Arte, cliques: Clique[]) {
  const vistas = cliques.map((c) => fotografar(arte, c))
  const encaixe = await alinhar(vistas)
  return { encaixe, rotulo: await costurar(vistas, encaixe, 1024) }
}
export const graus = (l: number[]) => l.map((c) => (c * 180) / Math.PI)

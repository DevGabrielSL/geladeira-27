import type { Foto } from '../nucleo/tipos'
import { guardarFoto } from './fotos'

/**
 * Transforma a foto de frente de uma lata no rótulo aberto que veste o modelo.
 * A foto mostra meio cilindro visto de lado; aqui ele é desenrolado.
 */

/** Corpo impresso da lata de 473 ml, em milímetros. */
export const CORPO = { largura: 66, altura: 127.5 }
export const RAZAO = CORPO.altura / CORPO.largura

export interface Ajuste {
  /** Centro do corpo da lata, em pixels da foto. */
  x: number
  y: number
  /** Largura do corpo da lata, em pixels da foto. */
  largura: number
  /** Radianos. */
  giro: number
  /** Quanto as bordas de cima e de baixo aparecem curvas, em raios. */
  curva: number
}

const LADO_MAXIMO = 3200

function tela(l: number, a: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const t = document.createElement('canvas')
  t.width = Math.max(1, Math.round(l))
  t.height = Math.max(1, Math.round(a))
  const c = t.getContext('2d', { willReadFrequently: false })
  if (!c) throw new Error('Este aparelho não conseguiu abrir a imagem.')
  return [t, c]
}

/** Redesenhar também descarta os metadados da foto, como o local. */
export async function abrirImagem(arquivo: Blob): Promise<HTMLCanvasElement> {
  let b: ImageBitmap
  try {
    b = await createImageBitmap(arquivo)
  } catch {
    throw new Error('Esta imagem não abriu. Tente uma foto em JPG, PNG ou WebP.')
  }
  const e = Math.min(1, LADO_MAXIMO / Math.max(b.width, b.height))
  const [t, c] = tela(b.width * e, b.height * e)
  c.imageSmoothingQuality = 'high'
  c.drawImage(b, 0, 0, t.width, t.height)
  b.close()
  return t
}

/** Se o fundo for liso ou transparente, acha a lata sozinho. */
export function encaixar(img: HTMLCanvasElement, sugestao?: Ajuste): Ajuste {
  const padrao: Ajuste = sugestao ?? {
    x: img.width / 2,
    y: img.height / 2,
    largura: Math.min(img.width * 0.86, (img.height * 0.72) / RAZAO),
    giro: 0,
    curva: 0.06,
  }
  const e = 200 / Math.max(img.width, img.height)
  const [t, c] = tela(img.width * e, img.height * e)
  c.drawImage(img, 0, 0, t.width, t.height)
  const { width: l, height: a } = t
  const d = c.getImageData(0, 0, l, a).data
  const em = (x: number, y: number) => {
    const i = (y * l + x) * 4
    return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!] as const
  }
  const diferenca = (p: readonly number[], q: readonly number[]) => Math.abs(p[0]! - q[0]!) + Math.abs(p[1]! - q[1]!) + Math.abs(p[2]! - q[2]!) + Math.abs(p[3]! - q[3]!)
  const cantos = [em(1, 1), em(l - 2, 1), em(1, a - 2), em(l - 2, a - 2)]
  const fundo = cantos[0]!
  if (cantos.some((k) => diferenca(k, fundo) > 48)) return padrao

  const colunas = new Array<number>(l).fill(0)
  const fileiras = new Array<number>(a).fill(0)
  for (let y = 0; y < a; y++) {
    for (let x = 0; x < l; x++) {
      if (diferenca(em(x, y), fundo) > 56) {
        colunas[x]!++
        fileiras[y]!++
      }
    }
  }
  const x0 = colunas.findIndex((n) => n > a * 0.3)
  const x1 = colunas.findLastIndex((n) => n > a * 0.3) + 1
  const lata = x1 - x0
  if (x0 < 0) return padrao
  const y0 = fileiras.findIndex((n) => n > lata * 0.4)
  const y1 = fileiras.findLastIndex((n) => n > lata * 0.4) + 1
  const razao = lata / (y1 - y0)
  if (y0 < 0 || razao < 0.3 || razao > 0.58) return padrao
  return {
    ...padrao,
    x: (x0 + x1) / 2 / e,
    // O corpo fica um pouco abaixo do meio: a tampa afunila mais que a base.
    y: (y0 + (y1 - y0) * 0.515) / e,
    largura: lata / e,
  }
}

/** Rótulo de meia volta, plano, com `l` pixels de largura. */
export function desenrolar(img: HTMLCanvasElement, aj: Ajuste, l: number): HTMLCanvasElement {
  const pl = Math.round(l * 1.25)
  const pa = Math.round(pl * RAZAO)
  const raio = pl / 2
  const folga = Math.ceil(Math.abs(aj.curva) * raio)
  const [plano, p] = tela(pl, pa + folga * 2)
  p.fillStyle = '#9aa7ae' // alumínio, se a foto não cobrir tudo
  p.fillRect(0, 0, plano.width, plano.height)
  p.imageSmoothingQuality = 'high'
  p.translate(pl / 2, folga + pa / 2)
  p.rotate(aj.giro)
  p.scale(pl / aj.largura, pl / aj.largura)
  p.drawImage(img, -aj.x, -aj.y)

  const [saida, c] = tela(l, (l * CORPO.altura) / ((Math.PI * CORPO.largura) / 2))
  for (let i = 0; i < saida.width; i++) {
    const ang = ((i + 0.5) / saida.width - 0.5) * Math.PI
    // 0,97 deixa de fora o fio de fundo que sobra na silhueta.
    const x = Math.min(pl - 1, Math.max(0, ((1 + Math.sin(ang) * 0.97) / 2) * pl))
    c.drawImage(plano, x, folga + aj.curva * raio * Math.cos(ang), 1, pa, i, 0, 1, saida.height)
  }
  return saida
}

/** Só a lata e uma margem: guarda os detalhes sem encher a memória do celular. */
export function isolarLata(img: HTMLCanvasElement, aj: Ajuste): { tela: HTMLCanvasElement; ajuste: Ajuste } {
  const meiaAltura = aj.largura * (RAZAO * 0.65 + 0.15)
  const meiaLargura = aj.largura * 0.62 + Math.abs(Math.sin(aj.giro)) * meiaAltura
  const x0 = Math.max(0, Math.floor(aj.x - meiaLargura))
  const y0 = Math.max(0, Math.floor(aj.y - meiaAltura))
  const l = Math.min(img.width, Math.ceil(aj.x + meiaLargura)) - x0
  const a = Math.min(img.height, Math.ceil(aj.y + meiaAltura)) - y0
  const e = Math.min(1, 960 / aj.largura)
  const [t, c] = tela(l * e, a * e)
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, x0, y0, l, a, 0, 0, t.width, t.height)
  return { tela: t, ajuste: { ...aj, x: (aj.x - x0) * e, y: (aj.y - y0) * e, largura: aj.largura * e } }
}

export async function paraJpeg(t: HTMLCanvasElement, qualidade: number): Promise<ArrayBuffer> {
  const b = await new Promise<Blob | null>((r) => t.toBlob(r, 'image/jpeg', qualidade))
  if (!b) throw new Error('Não foi possível preparar a foto.')
  return b.arrayBuffer()
}

/** JPEG com folga para a Contents API devolver o arquivo inteiro. */
export async function paraFoto(t: HTMLCanvasElement, limite = 600_000): Promise<Foto> {
  let bytes = await paraJpeg(t, 0.92)
  for (const q of [0.86, 0.78, 0.66, 0.5]) {
    if (bytes.byteLength <= limite) break
    bytes = await paraJpeg(t, q)
  }
  const foto: Foto = { id: crypto.randomUUID(), bytes, enviada: 0 }
  guardarFoto(foto.id, t)
  return foto
}

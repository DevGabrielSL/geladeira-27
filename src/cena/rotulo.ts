import { paletaDe } from '../nucleo/catalogo'
import type { Produto } from '../nucleo/tipos'
import { fotoDe, temLetras, visualDe, type Imagem } from './fotos'

/**
 * Rótulos originais desenhados em código. A largura dá a volta na lata, então
 * tudo se repete sem emenda; a frente fica no centro da imagem.
 */
type Ctx = CanvasRenderingContext2D
type Desenhavel = Pick<Produto, 'id' | 'colecao' | 'paleta' | 'foto'> & Partial<Pick<Produto, 'marca' | 'nome'>>

function sorteio(semente: string): () => number {
  let h = 2166136261
  for (const c of semente) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}

function luminancia(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

/** Contorno que se destaca de qualquer faixa: a cor mais escura, escurecida se preciso. */
function sombra(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const k = Math.min(1, 0.12 / Math.max(0.01, luminancia(hex)))
  return `rgb(${Math.round((n >> 16) * k)},${Math.round(((n >> 8) & 255) * k)},${Math.round((n & 255) * k)})`
}

/** Desenha três vezes para o que cruza a borda aparecer do outro lado. */
function emVolta(c: Ctx, l: number, f: () => void): void {
  for (const dx of [-l, 0, l]) {
    c.save()
    c.translate(dx, 0)
    f()
    c.restore()
  }
}

function aguaViva(c: Ctx, x: number, y: number, r: number, cores: readonly string[], rnd: () => number, forca: number, claro: boolean): void {
  const [fundo, meio, brilho, detalhe] = cores as [string, string, string, string]
  c.save()
  c.translate(x, y)
  c.rotate((rnd() - 0.5) * 0.35)
  c.lineCap = 'round'

  // Halo de luz na água
  const halo = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.4)
  halo.addColorStop(0, rgba(brilho, 0.42 * forca))
  halo.addColorStop(1, rgba(brilho, 0))
  c.fillStyle = halo
  c.fillRect(-r * 2.4, -r * 2.4, r * 4.8, r * 4.8)

  // Tentáculos finos
  for (let i = 0; i < 15; i++) {
    const t = i / 14 - 0.5
    const x0 = t * r * 1.8
    const comp = r * (2.5 + rnd() * 1.9)
    const onda = r * (0.12 + rnd() * 0.2)
    const fase = rnd() * 6.28
    const g = c.createLinearGradient(0, r * 0.2, 0, comp)
    // Em fundo claro, a tinta escura é que aparece.
    g.addColorStop(0, rgba(claro ? (i % 3 ? fundo : meio) : i % 3 ? brilho : detalhe, 0.9 * forca))
    g.addColorStop(1, rgba(claro ? fundo : brilho, 0))
    c.strokeStyle = g
    c.lineWidth = r * (i % 3 ? 0.022 : 0.042)
    c.beginPath()
    for (let k = 0; k <= 22; k++) {
      const v = k / 22
      const px = x0 * (1 - v * 0.35) + Math.sin(v * 7 + fase) * onda * v * 2
      c.lineTo(px, r * 0.25 + v * comp)
    }
    c.stroke()
  }

  // Daqui em diante a tinta cobre: somar luz estouraria o sino em branco.
  c.globalCompositeOperation = 'source-over'
  // Braços orais: fitas largas e translúcidas
  for (let i = 0; i < 4; i++) {
    const x0 = (i - 1.5) * r * 0.27
    const comp = r * (1.8 + rnd() * 0.8)
    const fase = rnd() * 6.28
    const ponto = (v: number, lado: number) => {
      const larg = r * 0.17 * (1 - v) * (1 + 0.5 * Math.sin(v * 26 + fase))
      return [x0 + Math.sin(v * 5 + fase) * r * 0.26 * v + lado * larg, r * 0.15 + v * comp] as const
    }
    c.beginPath()
    for (let k = 0; k <= 30; k++) c.lineTo(...ponto(k / 30, -1))
    for (let k = 30; k >= 0; k--) c.lineTo(...ponto(k / 30, 1))
    c.closePath()
    const g = c.createLinearGradient(0, 0, 0, comp)
    g.addColorStop(0, rgba(claro ? meio : detalhe, (claro ? 0.85 : 0.62) * forca))
    g.addColorStop(0.5, rgba(brilho, 0.34 * forca))
    g.addColorStop(1, rgba(meio, 0))
    c.fillStyle = g
    c.fill()
  }

  // Sino com a barra ondulada
  const sino = () => {
    c.beginPath()
    c.moveTo(-r, r * 0.22)
    c.bezierCurveTo(-r * 1.06, -r * 0.62, -r * 0.55, -r * 0.98, 0, -r * 0.98)
    c.bezierCurveTo(r * 0.55, -r * 0.98, r * 1.06, -r * 0.62, r, r * 0.22)
    const n = 8
    for (let i = 0; i < n; i++) {
      const xa = r - (i * 2 * r) / n
      const xb = r - ((i + 1) * 2 * r) / n
      c.quadraticCurveTo((xa + xb) / 2, r * 0.44, xb, r * 0.22)
    }
    c.closePath()
  }
  sino()
  const g = c.createRadialGradient(-r * 0.25, -r * 0.5, r * 0.05, 0, -r * 0.1, r * 1.25)
  g.addColorStop(0, rgba(detalhe, 0.96))
  g.addColorStop(0.2, rgba(brilho, 0.95))
  g.addColorStop(0.62, rgba(meio, 0.94))
  g.addColorStop(0.86, rgba(fundo, 0.9))
  g.addColorStop(1, rgba(brilho, 0.95))
  c.fillStyle = g
  c.fill()
  c.save()
  c.clip()
  // Nervuras e anéis que seguem o volume do sino
  for (let i = -4; i <= 4; i++) {
    c.strokeStyle = rgba(detalhe, (i % 2 ? 0.28 : 0.5) * forca)
    c.lineWidth = r * 0.026
    c.beginPath()
    c.moveTo(i * r * 0.035, -r * 0.92)
    c.quadraticCurveTo(i * r * 0.3, -r * 0.5, i * r * 0.245, r * 0.4)
    c.stroke()
  }
  for (let i = 0; i < 4; i++) {
    c.fillStyle = rgba(brilho, 0.5)
    c.strokeStyle = rgba(detalhe, 0.8)
    c.lineWidth = r * 0.022
    c.beginPath()
    c.ellipse((i - 1.5) * r * 0.31, -r * 0.3 + Math.abs(i - 1.5) * r * 0.08, r * 0.12, r * 0.2, (i - 1.5) * 0.35, 0, 7)
    c.fill()
    c.stroke()
  }
  c.restore()
  sino()
  c.strokeStyle = rgba(claro ? fundo : detalhe, 0.85 * forca)
  c.lineWidth = r * 0.032
  c.stroke()
  c.restore()
}

function abissal(c: Ctx, l: number, a: number, cores: readonly string[], rnd: () => number, agua?: string): void {
  const [fundo, meio, brilho, detalhe] = cores as [string, string, string, string]
  const g = c.createLinearGradient(0, 0, 0, a)
  c.fillStyle = fundo
  c.fillRect(0, 0, l, a)
  g.addColorStop(0, agua ?? rgba(meio, 0.5))
  g.addColorStop(0.42, agua ?? fundo)
  g.addColorStop(1, agua ?? fundo)
  c.fillStyle = g
  c.fillRect(0, 0, l, a)
  if (agua) {
    // Mais fundo, mais cor: a água escurece para a base.
    const s = c.createLinearGradient(0, a * 0.3, 0, a)
    s.addColorStop(0, rgba(fundo, 0))
    s.addColorStop(1, rgba(fundo, 0.42))
    c.fillStyle = s
    c.fillRect(0, 0, l, a)
  }
  // Somar luz só funciona no escuro; no claro, a tinta cobre.
  const mistura = agua ? 'source-over' : 'lighter'
  c.globalCompositeOperation = mistura
  // Feixes de luz vindos da superfície
  for (let i = 0; i < 9; i++) {
    const x = rnd() * l
    const w = l * (0.012 + rnd() * 0.03)
    const f = c.createLinearGradient(0, 0, 0, a * 0.75)
    f.addColorStop(0, rgba(brilho, agua ? 0.2 : 0.13))
    f.addColorStop(1, rgba(brilho, 0))
    c.fillStyle = f
    emVolta(c, l, () => {
      c.beginPath()
      c.moveTo(x, 0)
      c.lineTo(x + w, 0)
      c.lineTo(x + w * 3.4 - l * 0.05, a * 0.75)
      c.lineTo(x - l * 0.05, a * 0.75)
      c.fill()
    })
  }
  const vivas = [
    { x: 0.5, y: 0.34, r: 0.118, f: 1 },
    { x: 0.69, y: 0.62, r: 0.05, f: 0.75 },
    { x: 0.325, y: 0.7, r: 0.042, f: 0.6 },
    { x: 0.02, y: 0.36, r: 0.105, f: 0.95 },
    { x: 0.2, y: 0.24, r: 0.038, f: 0.55 },
    { x: 0.83, y: 0.22, r: 0.044, f: 0.6 },
  ]
  for (const v of vivas) {
    const s = sorteio(`${v.x}${v.y}`)
    const semente = s()
    emVolta(c, l, () => aguaViva(c, v.x * l, v.y * a, v.r * l, cores, sorteio(String(semente)), v.f, Boolean(agua)))
  }
  c.globalCompositeOperation = mistura
  for (let i = 0; i < 210; i++) {
    const r = l * (0.0006 + rnd() ** 3 * 0.0032)
    c.fillStyle = rgba(rnd() > 0.6 ? detalhe : brilho, 0.2 + rnd() * 0.6)
    c.beginPath()
    c.arc(rnd() * l, a * (0.08 + rnd() * 0.9), r, 0, 7)
    c.fill()
  }
  c.globalCompositeOperation = 'source-over'
}

function frequencia(c: Ctx, l: number, a: number, cores: readonly string[], rnd: () => number): void {
  const [c0, c1, c2, claro] = cores as [string, string, string, string]
  const ordem = [c0, c1, c2, claro, c0, c2, c1, c0]
  c.fillStyle = ordem[0]!
  c.fillRect(0, 0, l, a)
  const fase = rnd() * 6.28
  const passos = 240
  const borda = (n: number, u: number) => {
    const y = (n / ordem.length) * a
    // O pulso cresce na frente e no verso; ciclos inteiros fecham a volta.
    const envelope = 0.28 + 0.72 * Math.cos((u - 0.5) * 2 * Math.PI) ** 2
    const grave = Math.sin(u * 2 * Math.PI * 4 + fase + n * 0.62)
    const agudo = Math.sin(u * 2 * Math.PI * 9 - n * 0.9) * 0.22
    return y + (grave + agudo) * envelope * a * 0.074
  }
  for (let n = 1; n < ordem.length; n++) {
    c.fillStyle = ordem[n]!
    c.beginPath()
    c.moveTo(0, a)
    for (let i = 0; i <= passos; i++) c.lineTo((i / passos) * l, borda(n, i / passos))
    c.lineTo(l, a)
    c.fill()
  }
  // Harmônicos: linhas finas que acompanham duas das faixas
  for (const n of [2, 5]) {
    for (let k = 1; k <= 3; k++) {
      c.strokeStyle = claro
      c.lineWidth = a * (0.0075 - k * 0.0016)
      c.beginPath()
      for (let i = 0; i <= passos; i++) c.lineTo((i / passos) * l, borda(n + k * 0.17, i / passos))
      c.stroke()
    }
  }
}

/** Duas linhas quando o sabor é comprido, quebrando perto do meio. */
function quebrar(t: string): string[] {
  if (t.length <= 15) return [t]
  const espacos = [...t].flatMap((x, i) => (x === ' ' ? [i] : []))
  if (espacos.length === 0) return [t]
  const i = espacos.reduce((m, e) => (Math.abs(e - t.length / 2) < Math.abs(m - t.length / 2) ? e : m))
  return [t.slice(0, i), t.slice(i + 1)]
}

/** Marca e sabor escritos na nossa fonte, na frente e no verso. Nunca o logotipo. */
function nomear(c: Ctx, l: number, a: number, p: Desenhavel, cores: readonly string[], agua?: string): void {
  if (!p.marca || !temLetras()) return
  const marca = p.marca.toLocaleUpperCase('pt-BR')
  const [escura, , , clara] = [...cores].sort((x, y) => luminancia(x) - luminancia(y)) as [string, string, string, string]
  const abissal = p.colecao === 'abissal'
  const fundoClaro = agua !== undefined && luminancia(agua) > 0.6
  const [tinta, contorno] = fundoClaro ? [escura, clara] : [clara, sombra(escura)]
  const largura = l * 0.33
  const y = a * (abissal ? 0.7 : 0.47)
  if (abissal) {
    // Os tentáculos somem atrás do nome.
    const faixa = c.createLinearGradient(0, y - a * 0.17, 0, y + a * 0.24)
    const cor = agua ?? cores[0]!
    faixa.addColorStop(0, rgba(cor, 0))
    faixa.addColorStop(0.36, rgba(cor, 0.82))
    faixa.addColorStop(0.68, rgba(cor, 0.82))
    faixa.addColorStop(1, rgba(cor, 0))
    c.fillStyle = faixa
    c.fillRect(0, y - a * 0.17, l, a * 0.41)
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  const linha = (t: string, peso: number, tamanho: number, altura: number, cor: string) => {
    c.font = `${peso} ${tamanho}px "Anybody Variable"`
    const s = tamanho * Math.min(1, largura / c.measureText(t).width)
    c.font = `${peso} ${s}px "Anybody Variable"`
    c.lineWidth = s * (abissal ? 0.12 : 0.26)
    emVolta(c, l, () => {
      for (const x of [0, l / 2]) {
        c.strokeStyle = contorno
        c.strokeText(t, x, altura)
        c.fillStyle = cor
        c.fillText(t, x, altura)
      }
    })
    return s
  }
  const s = linha(marca, 900, a * 0.17, y, tinta)
  const partes = quebrar(p.nome ?? '')
  const passo = a * 0.066
  partes.forEach((t, i) => t && linha(t, 650, a * 0.066, y + s * 0.5 + passo * (0.75 + i * 1.05), abissal && !agua ? cores[2]! : tinta))
}

/** Um rótulo de volta inteira é deitado; o de uma foto só, em pé. */
const voltaInteira = (foto: Imagem) => foto.width > foto.height

/** Até onde a tinta sobe no ombro da lata, em milímetros. */
export const TOPO_PINTADO = 149.4
const FAIXA_OMBRO = (TOPO_PINTADO - 138.5) / (TOPO_PINTADO - 11)
/** Um rótulo mais alto que o corpo traz também a faixa do ombro, em cima. */
const comOmbro = (foto: Imagem) => voltaInteira(foto) && foto.width / foto.height < 1.5

/** A arte que sobe pelo ombro, quando o rótulo tem. Sem ela, o ombro é de metal. */
export function desenharOmbro(p: Desenhavel, largura: number, foto = fotoDe(p)): HTMLCanvasElement | null {
  if (!foto || !comOmbro(foto)) return null
  const tela = document.createElement('canvas')
  tela.width = largura
  tela.height = Math.max(8, Math.round((largura * 0.64 * FAIXA_OMBRO) / (1 - FAIXA_OMBRO)))
  const c = tela.getContext('2d')
  if (!c) return null
  c.imageSmoothingQuality = 'high'
  c.drawImage(foto, 0, 0, foto.width, foto.height * FAIXA_OMBRO, 0, 0, tela.width, tela.height)
  return tela
}

/** A foto cobre a frente e se repete no verso, com a emenda esfumada nos lados. */
function fotografado(c: Ctx, l: number, a: number, foto: Imagem): void {
  if (voltaInteira(foto)) {
    c.imageSmoothingQuality = 'high'
    const topo = comOmbro(foto) ? foto.height * FAIXA_OMBRO : 0
    return c.drawImage(foto, 0, topo, foto.width, foto.height - topo, 0, 0, l, a)
  }
  const sobra = l * 0.012
  const meia = l / 2 + sobra * 2
  for (const x of [l * 0.75 - sobra, -l * 0.25 - sobra]) c.drawImage(foto, x, 0, meia, a)
  const frente = document.createElement('canvas')
  frente.width = Math.ceil(meia)
  frente.height = a
  const f = frente.getContext('2d')
  if (!f) return
  f.drawImage(foto, 0, 0, frente.width, a)
  const g = f.createLinearGradient(0, 0, frente.width, 0)
  const borda = (sobra * 2) / meia
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(borda, '#000')
  g.addColorStop(1 - borda, '#000')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  f.globalCompositeOperation = 'destination-in'
  f.fillStyle = g
  f.fillRect(0, 0, frente.width, a)
  c.drawImage(frente, l * 0.25 - sobra, 0)
}

export function desenharRotulo(p: Desenhavel, largura: number, foto = fotoDe(p)): HTMLCanvasElement {
  const tela = document.createElement('canvas')
  tela.width = largura
  tela.height = Math.round(largura * 0.64)
  const c = tela.getContext('2d')
  if (!c) return tela
  const { cores, agua } = paletaDe(p)
  const rnd = sorteio(p.id + p.paleta)
  if (foto) fotografado(c, tela.width, tela.height, foto)
  else {
    if (p.colecao === 'abissal') abissal(c, tela.width, tela.height, cores, rnd, agua)
    else frequencia(c, tela.width, tela.height, cores, rnd)
    nomear(c, tela.width, tela.height, p, cores, agua)
  }
  return tela
}

/** Perfil da lata de 473 ml em milímetros: [raio, altura]. */
export const PERFIL = {
  corpo: [[32.2, 11], [32.9, 13.5], [33, 17], [33, 60], [33, 100], [33, 131], [32.8, 134.5], [31.9, 138.5]] as [number, number][],
  base: [[0, 9], [14, 7.6], [20, 4.4], [23.4, 0.9], [24.4, 0], [25.6, 0.5], [27.6, 4], [30.4, 8], [32.2, 11]] as [number, number][],
  ombro: [[31.9, 138.5], [30.4, 142.6], [28.6, 146.6], [27.4, 149.4], [27.2, 151], [28, 152.2], [28.4, 153.6], [28.1, 155], [27.3, 155.7], [26.5, 155.2], [26.1, 153.4], [25.7, 150], [25, 149], [24.2, 149.2], [23.7, 150.4], [23.2, 151], [0, 151]] as [number, number][],
}

/** Lata em 2D: usada antes do 3D, nas miniaturas e quando não há WebGL. */
export function desenharLata(p: Desenhavel, alturaPx: number, foto?: Imagem, giro = 0): HTMLCanvasElement {
  const e = alturaPx / 166
  const tela = document.createElement('canvas')
  tela.width = Math.ceil(70 * e)
  tela.height = Math.ceil(166 * e)
  const c = tela.getContext('2d')
  if (!c) return tela
  const cx = tela.width / 2
  const y = (mm: number) => (161 - mm) * e
  const inclina = 0.2 // vista levemente de cima

  const contorno = (pts: [number, number][]) => {
    c.beginPath()
    for (const [r, h] of pts) c.lineTo(cx - r * e, y(h))
    const topo = pts.at(-1)!
    c.ellipse(cx, y(topo[1]), topo[0] * e, topo[0] * e * inclina, 0, Math.PI, 0, true)
    for (const [r, h] of [...pts].reverse()) c.lineTo(cx + r * e, y(h))
    const pe = pts[0]!
    c.ellipse(cx, y(pe[1]), pe[0] * e, pe[0] * e * inclina, 0, 0, Math.PI)
    c.closePath()
  }
  const metal = c.createLinearGradient(cx - 33 * e, 0, cx + 33 * e, 0)
  for (const [t, cor] of [[0, '#6d7f8a'], [0.1, '#dbe6ec'], [0.24, '#ffffff'], [0.42, '#a9b9c3'], [0.62, '#7f929e'], [0.84, '#f3f8fb'], [1, '#75868f']] as const) metal.addColorStop(t, cor)

  c.fillStyle = metal
  contorno([[24.4, 0], [27.6, 4], [32.2, 11]])
  c.fill()
  contorno([[31.9, 138.5], [28.6, 146.6], [27.2, 151], [28.4, 153.6]])
  c.fill()

  // Rótulo enrolado: cada coluna recebe a fatia certa do cilindro.
  const larguraRotulo = Math.max(256, Math.round(alturaPx * 1.5))
  const rotulo = desenharRotulo(p, larguraRotulo, foto ?? fotoDe(p))
  const r = 33 * e
  const ombro = desenharOmbro(p, larguraRotulo, foto ?? fotoDe(p))
  if (ombro) {
    // O ombro afina: vai em anéis, de cima para baixo, cada um com o seu raio.
    const aneis = Math.max(6, Math.round(alturaPx / 40))
    for (let i = 0; i < aneis; i++) {
      const [h1, h0] = [i, i + 1].map((n) => TOPO_PINTADO - (n / aneis) * (TOPO_PINTADO - 138.5)) as [number, number]
      const raio = (31.9 - ((h1 + h0) / 2 - 138.5) * 0.413) * e
      for (let x = -Math.ceil(raio); x < raio; x++) {
        const s = Math.max(-1, Math.min(1, x / raio))
        const volta = 0.5 + giro + Math.asin(s) / (2 * Math.PI)
        c.drawImage(ombro, Math.min(ombro.width - 1, (volta - Math.floor(volta)) * ombro.width), (i / aneis) * ombro.height, 1, ombro.height / aneis, cx + x, y(h1) + Math.sqrt(1 - s * s) * raio * inclina, 1.6, y(h0) - y(h1) + 1.5)
      }
    }
    const brilho = c.createLinearGradient(cx - r, 0, cx + r, 0)
    for (const [t, cor] of [[0, 'rgba(4,22,34,.5)'], [0.16, 'rgba(4,22,34,.12)'], [0.24, 'rgba(255,255,255,.5)'], [0.32, 'rgba(255,255,255,0)'], [0.8, 'rgba(4,22,34,.2)'], [1, 'rgba(4,22,34,.5)']] as const) brilho.addColorStop(t, cor)
    c.fillStyle = brilho
    contorno([[31.9, 138.5], [27.4, TOPO_PINTADO]])
    c.fill()
  }
  c.save()
  contorno(PERFIL.corpo)
  c.clip()
  const topo = y(138.5)
  const alt = y(11) - topo
  for (let x = -Math.ceil(r); x < r; x++) {
    const s = Math.max(-1, Math.min(1, x / r))
    const volta = 0.5 + giro + Math.asin(s) / (2 * Math.PI)
    const u = volta - Math.floor(volta)
    const queda = Math.sqrt(1 - s * s) * r * inclina
    c.drawImage(rotulo, Math.min(rotulo.width - 1, u * rotulo.width), 0, 1, rotulo.height, cx + x, topo + queda, 1.6, alt)
  }
  const luz = c.createLinearGradient(cx - r, 0, cx + r, 0)
  for (const [t, cor] of [[0, 'rgba(4,22,34,.72)'], [0.13, 'rgba(4,22,34,.12)'], [0.2, 'rgba(255,255,255,.62)'], [0.27, 'rgba(255,255,255,.1)'], [0.55, 'rgba(4,22,34,0)'], [0.82, 'rgba(4,22,34,.34)'], [0.9, 'rgba(255,255,255,.3)'], [1, 'rgba(4,22,34,.7)']] as const) luz.addColorStop(t, cor)
  c.fillStyle = luz
  c.fillRect(0, 0, tela.width, tela.height)
  c.restore()

  // Tampa
  const ty = y(153.6)
  c.fillStyle = metal
  c.beginPath()
  c.ellipse(cx, ty, 28.4 * e, 28.4 * e * inclina, 0, 0, 7)
  c.fill()
  const fundoTampa = c.createLinearGradient(0, ty - 5 * e, 0, ty + 5 * e)
  fundoTampa.addColorStop(0, '#74868f')
  fundoTampa.addColorStop(1, '#e8f0f4')
  c.fillStyle = fundoTampa
  c.beginPath()
  c.ellipse(cx, ty + 0.5 * e, 25.4 * e, 25 * e * inclina, 0, 0, 7)
  c.fill()

  if (alturaPx > 160) {
    const rnd = sorteio(p.id)
    for (let i = 0; i < 90; i++) {
      const gx = cx + (rnd() * 2 - 1) * 31 * e
      const gy = y(14 + rnd() * 122)
      const gr = e * (0.35 + rnd() ** 3 * 1.5)
      const g = c.createRadialGradient(gx - gr * 0.3, gy - gr * 0.4, 0, gx, gy, gr)
      g.addColorStop(0, 'rgba(255,255,255,.85)')
      g.addColorStop(0.35, 'rgba(255,255,255,.14)')
      g.addColorStop(0.85, 'rgba(3,20,32,.24)')
      g.addColorStop(1, 'rgba(255,255,255,.3)')
      c.fillStyle = g
      c.beginPath()
      c.ellipse(gx, gy, gr, gr * 1.15, 0, 0, 7)
      c.fill()
    }
  }
  return tela
}

const miniaturas = new Map<string, string>()
export const miniaturaPronta = (p: Desenhavel): string | undefined => miniaturas.get(visualDe(p))

export function miniatura(p: Desenhavel): string {
  const chave = visualDe(p)
  let url = miniaturas.get(chave)
  if (!url) {
    url = desenharLata(p, 144).toDataURL('image/png')
    miniaturas.set(chave, url)
  }
  return url
}

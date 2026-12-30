/**
 * Monta o rótulo inteiro da lata com fotos tiradas ao redor dela.
 *
 * Cada foto vê um pedaço do cilindro com perspectiva. O programa descobre sozinho
 * a distância da câmera e quanto a lata girou entre as fotos, comparando o que
 * aparece em duas fotos vizinhas. Depois desenrola, iguala a luz e junta.
 *
 * Só contas sobre pixels, sem DOM: o mesmo código roda no aparelho e nos testes.
 */
import { CORPO, type Ajuste } from './recorte'

export interface Vista {
  dados: Uint8ClampedArray
  largura: number
  altura: number
  ajuste: Ajuste
}

export interface Camera {
  /** Raio da lata dividido pela distância até a câmera. */
  k: number
  /** Quanto o celular aponta para baixo, em radianos. */
  mira: number
}

export interface Encaixe extends Camera {
  /** Ordem das fotos seguindo o rótulo da esquerda para a direita. */
  ordem: number[]
  /** Centro de cada foto no rótulo, em radianos, na mesma ordem. */
  centros: number[]
  /** Quanto cada foto está fora de altura, em raios. */
  alturas: number[]
  /** Moldura corrigida de cada foto, na ordem em que foram tiradas. */
  ajustes: Ajuste[]
  /** 0 a 1: quanto as fotos vizinhas concordam onde se encontram. */
  confianca: number
}

export interface Rotulo {
  dados: Uint8ClampedArray<ArrayBuffer>
  largura: number
  altura: number
}

/** Distância comum ao fotografar com o celular na mão. */
export const K_INICIAL = 0.13
const GRAU = Math.PI / 180
const VOLTA = Math.PI * 2
/** Altura do corpo em raios. */
const ALTO = CORPO.altura / (CORPO.largura / 2)
/** Daqui para fora a lata aparece de raspão e não serve para comparar. */
const ALCANCE = 70 * GRAU

/**
 * Uma reta do cilindro, do alto ao fundo, vista pela câmera. Devolve onde cada
 * altura cai na foto, a partir do centro da moldura.
 */
function geratriz(aj: Pick<Ajuste, 'largura' | 'curva'>, cam: Camera, ang: number): (h: number) => [number, number] {
  const { k, mira } = cam
  const [cos, sen] = [Math.cos(mira), Math.sin(mira)]
  const lado = 1 - k * k
  // Quanto a câmera está acima do meio da lata, em raios.
  const acima = (aj.curva * lado) / k
  const zMoldura = lado * cos + k * acima * sen
  const yMoldura = (acima * cos - (lado / k) * sen) / zMoldura
  const f = ((aj.largura / 2) * zMoldura) / Math.sqrt(lado)
  const fundo = 1 - k * Math.cos(ang)
  const s = Math.sin(ang)
  return (h) => {
    const y = h + acima
    const z = fundo * cos + k * y * sen
    return [(f * s) / z, f * ((y * cos - (fundo / k) * sen) / z - yMoldura)]
  }
}

/** Contorno de uma altura da lata, para desenhar a moldura. */
export const projetar = (aj: Pick<Ajuste, 'largura' | 'curva'>, k: number, ang: number, h: number): [number, number] => geratriz(aj, { k, mira: 0 }, ang)(h)

interface Reduzida {
  /** Vermelho, verde e azul intercalados. */
  cor: Float32Array
  largura: number
  altura: number
  ajuste: Ajuste
}

/** Média por blocos: comparar em tamanho menor é rápido e ignora o ruído da câmera. */
function reduzir(v: Vista, larguraDaLata: number): Reduzida {
  const n = Math.max(1, Math.floor(v.ajuste.largura / larguraDaLata))
  const largura = Math.floor(v.largura / n)
  const altura = Math.floor(v.altura / n)
  const cor = new Float32Array(largura * altura * 3)
  for (let y = 0; y < altura * n; y++) {
    const linha = Math.floor(y / n) * largura
    for (let x = 0; x < largura * n; x++) {
      const i = (y * v.largura + x) * 4
      const o = (linha + Math.floor(x / n)) * 3
      cor[o]! += v.dados[i]!
      cor[o + 1]! += v.dados[i + 1]!
      cor[o + 2]! += v.dados[i + 2]!
    }
  }
  const area = n * n
  for (let i = 0; i < cor.length; i++) cor[i]! /= area
  const a = v.ajuste
  return { cor, largura, altura, ajuste: { ...a, x: a.x / n - 0.5, y: a.y / n - 0.5, largura: a.largura / n } }
}

/** Uma foto desenrolada: colunas de ângulo, linhas de altura. */
interface Tira {
  cor: Float32Array
  /** Desenho sem a luz do ambiente, para comparar com a vizinha. */
  traco: Float32Array
  colunas: number
  linhas: number
}

function desfocar(f: Float32Array, colunas: number, linhas: number, raio: number): Float32Array {
  const meio = new Float32Array(f.length)
  const saida = new Float32Array(f.length)
  const correr = (de: Float32Array, para: Float32Array, n: number, passo: number, inicio: number) => {
    let soma = 0
    let conta = 0
    for (let i = 0; i < Math.min(raio, n); i++) {
      soma += de[inicio + i * passo]!
      conta++
    }
    for (let i = 0; i < n; i++) {
      if (i + raio < n) {
        soma += de[inicio + (i + raio) * passo]!
        conta++
      }
      if (i - raio - 1 >= 0) {
        soma -= de[inicio + (i - raio - 1) * passo]!
        conta--
      }
      para[inicio + i * passo] = soma / conta
    }
  }
  for (let y = 0; y < linhas; y++) correr(f, meio, colunas, 1, y * colunas)
  for (let x = 0; x < colunas; x++) correr(meio, saida, linhas, colunas, x)
  return saida
}

function abrirTira(r: Reduzida, cam: Camera, passo: number): Tira {
  const colunas = 2 * Math.round(ALCANCE / passo) + 1
  const linhas = Math.round(ALTO / passo)
  const cor = new Float32Array(colunas * linhas * 3)
  const luz = new Float32Array(colunas * linhas)
  const [cos, sen] = [Math.cos(r.ajuste.giro), Math.sin(r.ajuste.giro)]
  for (let x = 0; x < colunas; x++) {
    const ang = (x - (colunas - 1) / 2) * passo
    const ponto = geratriz(r.ajuste, cam, ang)
    for (let y = 0; y < linhas; y++) {
      const [px, py] = ponto((y + 0.5) * passo - ALTO / 2)
      const u = Math.min(r.largura - 1.001, Math.max(0, r.ajuste.x + cos * px + sen * py))
      const v = Math.min(r.altura - 1.001, Math.max(0, r.ajuste.y - sen * px + cos * py))
      const [ui, vi] = [Math.floor(u), Math.floor(v)]
      const [fu, fv] = [u - ui, v - vi]
      const i = (vi * r.largura + ui) * 3
      const j = i + r.largura * 3
      const o = y * colunas + x
      for (let c = 0; c < 3; c++) {
        cor[o * 3 + c] = (r.cor[i + c]! * (1 - fu) + r.cor[i + 3 + c]! * fu) * (1 - fv) + (r.cor[j + c]! * (1 - fu) + r.cor[j + 3 + c]! * fu) * fv
      }
      luz[o] = 0.3 * cor[o * 3]! + 0.59 * cor[o * 3 + 1]! + 0.11 * cor[o * 3 + 2]!
    }
  }
  const fundo = desfocar(luz, colunas, linhas, Math.round((9 * GRAU) / passo))
  for (let i = 0; i < luz.length; i++) luz[i]! -= fundo[i]!
  return { cor, traco: luz, colunas, linhas }
}

/** Parecença entre a direita de `a` e a esquerda de `b`, deslocadas `giro` colunas e `dy` linhas. */
function comparar(a: Tira, b: Tira, giro: number, dy: number): number {
  let [ab, aa, bb, n] = [0, 0, 0, 0]
  const y0 = Math.max(0, -dy)
  const y1 = Math.min(a.linhas, a.linhas - dy)
  for (let y = y0; y < y1; y++) {
    const la = y * a.colunas
    const lb = (y + dy) * b.colunas - giro
    for (let x = giro; x < a.colunas; x++) {
      const p = a.traco[la + x]!
      const q = b.traco[lb + x]!
      ab += p * q
      aa += p * p
      bb += q * q
      n++
    }
  }
  // O termo constante faz uma área lisa valer perto de zero, em vez de inventar um encaixe.
  return n === 0 ? 0 : (2 * ab) / (aa + bb + 40 * n)
}

interface Par {
  giro: number
  dy: number
  nota: number
  valor: number
}

function procurar(a: Tira, b: Tira, passo: number, giros: [number, number], dys: [number, number]): Par {
  let melhor: Par = { giro: Math.round((90 * GRAU) / passo), dy: 0, nota: 0, valor: -Infinity }
  for (let giro = giros[0]; giro <= giros[1]; giro++) {
    if (giro < 0 || giro >= a.colunas) continue
    const desvio = ((giro * passo) / GRAU - 90) / 25
    for (let dy = dys[0]; dy <= dys[1]; dy++) {
      const nota = comparar(a, b, giro, dy)
      const valor = nota - 0.08 * desvio * desvio - 0.1 * (dy * passo) ** 2
      if (valor > melhor.valor) melhor = { giro, dy, nota, valor }
    }
  }
  return melhor
}

const pausa = () => new Promise<void>((r) => setTimeout(r))
const avaliar = (pares: readonly Par[], passo: number, k: number) => {
  const falta = (pares.reduce((s, p) => s + p.giro, 0) * passo) / GRAU - 360
  return pares.reduce((s, p) => s + p.valor, 0) - (falta / 14) ** 2 * 0.25 - 0.05 * ((k - K_INICIAL) / 0.1) ** 2
}

/** O que o ajuste fino pode mexer em cada foto: posição no rótulo e folga da moldura. */
interface Pose {
  centro: number
  altura: number
  /** Em larguras da lata. */
  x: number
  tamanho: number
  giro: number
}
/** Só o desenho da foto, sem as manchas de luz. */
interface Traco {
  luz: Float32Array
  largura: number
  altura: number
  ajuste: Ajuste
}

function tracar(v: Vista, larguraDaLata: number): Traco {
  const { cor, largura, altura, ajuste } = reduzir(v, larguraDaLata)
  const luz = new Float32Array(largura * altura)
  for (let i = 0; i < luz.length; i++) luz[i] = 0.3 * cor[i * 3]! + 0.59 * cor[i * 3 + 1]! + 0.11 * cor[i * 3 + 2]!
  // O fundo da foto fica fora da conta: claro contra uma lata preta, ele mancharia a borda.
  const dentro = new Float32Array(luz.length)
  const [cos, sen] = [Math.cos(ajuste.giro), Math.sin(ajuste.giro)]
  const limite = ajuste.largura * 0.485
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = y * largura + x
      if (Math.abs((x - ajuste.x) * cos - (y - ajuste.y) * sen) < limite) dentro[i] = 1
      else luz[i] = 0
    }
  }
  const raio = Math.max(3, Math.round(ajuste.largura * 0.03))
  const fundo = desfocar(luz, largura, altura, raio)
  const area = desfocar(dentro, largura, altura, raio)
  for (let i = 0; i < luz.length; i++) luz[i] = dentro[i] === 1 ? luz[i]! - fundo[i]! / area[i]! : 0
  return { luz, largura, altura, ajuste }
}

const corrigir = (a: Ajuste, p: Pose, curva: number): Ajuste => ({ ...a, curva: a.curva + curva, x: a.x + p.x * a.largura, largura: a.largura * (1 + p.tamanho), giro: a.giro + p.giro })

/** Lê uma coluna do cilindro, do alto para baixo. */
function lerColuna(t: Traco, aj: Ajuste, cam: Camera, ang: number, desnivel: number, passo: number, saida: Float32Array): void {
  const [cos, sen] = [Math.cos(aj.giro), Math.sin(aj.giro)]
  const ponto = geratriz(aj, cam, ang)
  for (let y = 0; y < saida.length; y++) {
    const [px, py] = ponto((y + 0.5) * passo - ALTO / 2 + desnivel)
    const u = Math.min(t.largura - 1.001, Math.max(0, aj.x + cos * px + sen * py))
    const v = Math.min(t.altura - 1.001, Math.max(0, aj.y - sen * px + cos * py))
    const [ui, vi] = [Math.floor(u), Math.floor(v)]
    const [fu, fv] = [u - ui, v - vi]
    const i = vi * t.largura + ui
    const j = i + t.largura
    saida[y] = (t.luz[i]! * (1 - fu) + t.luz[i + 1]! * fu) * (1 - fv) + (t.luz[j]! * (1 - fu) + t.luz[j + 1]! * fu) * fv
  }
}

/** Trecho do rótulo que duas fotos vizinhas enxergam bem, lido nas duas. */
function lerPar(a: Traco, pa: Pose, b: Traco, pb: Pose, volta: number, g: Geral, passo: number, colunas: number, saida: [Float32Array, Float32Array]): void {
  const linhas = saida[0].length / colunas
  const [aa, ab] = [corrigir(a.ajuste, pa, g.curva), corrigir(b.ajuste, pb, g.curva)]
  const giro = pb.centro + volta - pa.centro
  for (let x = 0; x < colunas; x++) {
    // Centrado na emenda, para as duas fotos usarem a mesma parte boa.
    const d = (x - (colunas - 1) / 2) * passo
    lerColuna(a, aa, g, giro / 2 + d, pa.altura, passo, saida[0].subarray(x * linhas, (x + 1) * linhas))
    lerColuna(b, ab, g, d - giro / 2, pb.altura, passo, saida[1].subarray(x * linhas, (x + 1) * linhas))
  }
}

interface Geral extends Camera {
  curva: number
}
const DA_FOTO = ['centro', 'altura', 'x', 'tamanho', 'giro'] as const
const DE_TODAS = ['curva', 'mira', 'k'] as const
/** Erro comum de quem fotografa e encaixa à mão: puxa a solução para perto do que foi feito. */
const COMUM = { centro: 3 * GRAU, altura: 0.06, x: 0.008, tamanho: 0.02, giro: 0.025, curva: 0.12, mira: 0.2, k: 0.05 }
const CONFIA = 0.0006
/** Diferença, em contrastes do desenho, a partir da qual um ponto é tratado como reflexo. */
const REFLEXO = 4

/** Resolve o sistema simétrico por eliminação com pivô. */
function resolver(m: Float64Array[], v: Float64Array): Float64Array {
  const n = v.length
  for (let i = 0; i < n; i++) {
    let p = i
    for (let j = i + 1; j < n; j++) if (Math.abs(m[j]![i]!) > Math.abs(m[p]![i]!)) p = j
    ;[m[i], m[p]] = [m[p]!, m[i]!]
    ;[v[i], v[p]] = [v[p]!, v[i]!]
    for (let j = i + 1; j < n; j++) {
      const f = m[j]![i]! / m[i]![i]!
      if (f === 0) continue
      for (let c = i; c < n; c++) m[j]![c]! -= f * m[i]![c]!
      v[j]! -= f * v[i]!
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) v[i]! -= m[i]![c]! * v[c]!
    v[i]! /= m[i]![i]!
  }
  return v
}

/**
 * Ajusta tudo de uma vez, por mínimos quadrados: onde cada foto está, o erro de
 * cada moldura e a posição da câmera. Resolver junto importa, porque girar um
 * pouco e deslocar um pouco parecem a mesma coisa quando vistos em separado.
 * A última foto também encontra a primeira, então a volta sempre fecha em 360.
 */
/**
 * Quanto duas fotos concordam. Faixas horizontais combinam com qualquer giro,
 * então, para saber se o giro é de confiar, elas são descontadas linha a linha.
 */
function acordo([a, b]: [Float32Array, Float32Array], colunas: number, semFaixas: boolean): number {
  const linhas = a.length / colunas
  let [xy, xx] = [0, 0]
  for (let y = 0; y < linhas; y++) {
    let [ma, mb] = [0, 0]
    if (semFaixas) {
      for (let x = 0; x < colunas; x++) {
        ma += a[x * linhas + y]! / colunas
        mb += b[x * linhas + y]! / colunas
      }
    }
    for (let i = y; i < a.length; i += linhas) {
      const [p, q] = [a[i]! - ma, b[i]! - mb]
      xy += 2 * p * q
      xx += p * p + q * q + 40
    }
  }
  return Math.max(0, xy / xx)
}

interface Refino {
  /** Concordância geral, para escolher entre palpites. */
  nota: number
  poses: Pose[]
  geral: Geral
  vetor: Float64Array
  confianca: number
}

async function refinar(vistas: readonly Vista[], ordem: readonly number[], inicio: readonly Pose[], base: Geral, niveis: readonly (readonly [number, number, number])[], partida?: Float64Array): Promise<Refino> {
  const n = ordem.length
  const total = n * DA_FOTO.length + DE_TODAS.length
  /** A primeira foto é a frente: fica no centro e serve de altura. */
  const presa = (i: number) => i < 2
  const abrir = (v: Float64Array): [Pose[], Geral] => {
    const ps = inicio.map((p, i) => Object.fromEntries(DA_FOTO.map((c, j) => [c, p[c] + v[i * DA_FOTO.length + j]! * COMUM[c]])) as unknown as Pose)
    const [curva, mira, dk] = DE_TODAS.map((c, j) => v[n * DA_FOTO.length + j]! * COMUM[c]) as [number, number, number]
    return [ps, { curva: base.curva + curva, mira: Math.max(-0.6, Math.min(0.6, base.mira + mira)), k: Math.max(0.02, Math.min(0.32, base.k + dk)) }]
  }

  let vetor = partida ?? new Float64Array(total)
  let [confianca, nota] = [0, 0]
  for (const [largura, graus, meio] of niveis) {
    const passo = graus * GRAU
    const tracos = ordem.map((i) => tracar(vistas[i]!, largura))
    const colunas = 2 * Math.round(meio / graus) + 1
    const tamanho = colunas * Math.floor(ALTO / passo)
    const par = (): [Float32Array, Float32Array] => [new Float32Array(tamanho), new Float32Array(tamanho)]
    const ler = (p: number, ps: Pose[], g: Geral, saida: [Float32Array, Float32Array]) => {
      const q = (p + 1) % n
      lerPar(tracos[p]!, ps[p]!, tracos[q]!, ps[q]!, q === 0 ? VOLTA : 0, g, passo, colunas, saida)
    }
    /** Diferença entre as fotos, na escala do contraste do desenho. */
    const medir = (v: Float64Array) => {
      const [ps, g] = abrir(v)
      return Array.from({ length: n }, (_, p) => {
        const d = par()
        ler(p, ps, g, d)
        return d
      })
    }
    let atuais = medir(vetor)
    let soma = 0
    for (const [a, b] of atuais) for (let i = 0; i < tamanho; i++) soma += a[i]! ** 2 + b[i]! ** 2
    const escala = 1 / Math.sqrt(soma / (2 * n * tamanho) + 40)
    const custo = (ds: [Float32Array, Float32Array][], v: Float64Array) => {
      let s = 0
      // Reflexo ou gota em uma foto só não pode arrastar a solução: o peso satura.
      for (const [a, b] of ds) for (let i = 0; i < tamanho; i++) s += REFLEXO ** 2 * Math.log1p((((a[i]! - b[i]!) * escala) / REFLEXO) ** 2)
      return s / (n * tamanho) + CONFIA * v.reduce((x, y) => x + y * y, 0)
    }
    let melhor = custo(atuais, vetor)
    let freio = 0.01
    const outros = par()
    for (let volta = 0; volta < 12; volta++) {
      const m = Array.from({ length: total }, () => new Float64Array(total))
      const alvo = new Float64Array(total)
      for (let p = 0; p < n; p++) {
        const q = (p + 1) % n
        const [a, b] = atuais[p]!
        const indices: number[] = []
        for (const f of [p, q]) for (let j = 0; j < DA_FOTO.length; j++) if (!presa(f * DA_FOTO.length + j)) indices.push(f * DA_FOTO.length + j)
        for (let j = 0; j < DE_TODAS.length; j++) indices.push(n * DA_FOTO.length + j)
        const derivadas = indices.map((i) => {
          const v = vetor.slice()
          v[i]! += 0.04
          const [ps, g] = abrir(v)
          ler(p, ps, g, outros)
          const d = new Float32Array(tamanho)
          for (let x = 0; x < tamanho; x++) d[x] = ((outros[0][x]! - outros[1][x]! - a[x]! + b[x]!) * escala) / 0.04
          return d
        })
        const peso = new Float32Array(tamanho)
        for (let x = 0; x < tamanho; x++) peso[x] = 1 / (1 + (((a[x]! - b[x]!) * escala) / REFLEXO) ** 2) / (n * tamanho)
        indices.forEach((i, u) => {
          const du = derivadas[u]!
          let r = 0
          for (let x = 0; x < tamanho; x++) r += du[x]! * (a[x]! - b[x]!) * escala * peso[x]!
          alvo[i]! -= r
          for (let w = u; w < indices.length; w++) {
            const dw = derivadas[w]!
            let s = 0
            for (let x = 0; x < tamanho; x++) s += du[x]! * dw[x]! * peso[x]!
            m[i]![indices[w]!]! += s
            if (w !== u) m[indices[w]!]![i]! += s
          }
        })
      }
      let andou = 0
      for (let tentativa = 0; tentativa < 6; tentativa++) {
        const passoDe = resolver(
          m.map((l, i) => {
            const c = l.slice()
            c[i]! += CONFIA + freio * (l[i]! + CONFIA)
            return c
          }),
          alvo.map((x, i) => x - CONFIA * vetor[i]!),
        )
        const novo = vetor.map((x, i) => x + passoDe[i]!)
        const ds = medir(novo)
        const c = custo(ds, novo)
        if (c < melhor) {
          andou = melhor - c
          melhor = c
          vetor = novo
          atuais = ds
          freio = Math.max(1e-4, freio / 4)
          break
        }
        freio *= 6
      }
      await pausa()
      if (andou < 1e-5) break
    }
    nota = atuais.reduce((s, d) => s + acordo(d, colunas, false), 0) / n
    confianca = atuais.reduce((s, d) => s + acordo(d, colunas, true), 0) / n
  }
  const [poses, geral] = abrir(vetor)
  return { poses, geral, vetor, confianca, nota }
}

/** Jeitos comuns de segurar o celular: na altura da lata, mais alto, mais baixo, inclinado ou não. */
const JEITOS = [
  { curva: 0, mira: 0 },
  { curva: 0.06, mira: 4 * GRAU },
  { curva: 0.12, mira: 0 },
  { curva: 0.12, mira: 8 * GRAU },
  { curva: 0.2, mira: 13 * GRAU },
  { curva: -0.12, mira: -4 * GRAU },
] as const

/** Descobre distância, giro entre as fotos, desníveis e corrige as molduras. */
export async function alinhar(vistas: readonly Vista[]): Promise<Encaixe> {
  const n = vistas.length
  const direta = vistas.map((_, i) => i)
  // Quem gira a lata para o outro lado também acerta.
  const inversa = [0, ...direta.slice(1).reverse()]

  const curvada = (r: Reduzida, curva: number): Reduzida => ({ ...r, ajuste: { ...r.ajuste, curva: r.ajuste.curva + curva } })
  const grosso = 2 * GRAU
  const pequenas = vistas.map((v) => reduzir(v, 58))
  const candidatos: { valor: number; geral: Geral; ordem: number[]; pares: Par[] }[] = []
  for (const jeito of JEITOS) {
    let melhor = { valor: -Infinity, geral: { ...jeito, k: K_INICIAL } as Geral, ordem: direta, pares: [] as Par[] }
    for (let k = 0.04; k < 0.27; k += 0.03) {
      const geral = { ...jeito, k }
      const tiras = pequenas.map((r) => abrirTira(curvada(r, jeito.curva), geral, grosso))
      for (const ordem of [direta, inversa]) {
        const pares = ordem.map((i, p) => procurar(tiras[i]!, tiras[ordem[(p + 1) % n]!]!, grosso, [29, 61], [-3, 3]))
        const valor = avaliar(pares, grosso, k)
        if (valor > melhor.valor) melhor = { valor, geral, ordem, pares }
      }
    }
    candidatos.push(melhor)
    await pausa()
  }
  candidatos.sort((a, b) => b.valor - a.valor)

  // Os três melhores palpites passam por um ajuste rápido; segue quem mais concordar.
  const passo = 1 * GRAU
  const medias = vistas.map((v) => reduzir(v, 115))
  let eleito: { r: Refino; ordem: number[]; inicio: Pose[]; base: Geral } | null = null
  for (const c of candidatos.slice(0, 3)) {
    const tiras = medias.map((r) => abrirTira(curvada(r, c.geral.curva), c.geral, passo))
    const pares = c.ordem.map((i, p) => {
      const { giro, dy } = c.pares[p]!
      return procurar(tiras[i]!, tiras[c.ordem[(p + 1) % n]!]!, passo, [giro * 2 - 3, giro * 2 + 3], [dy * 2 - 2, dy * 2 + 2])
    })
    // A volta fecha em 360 graus e na mesma altura: a sobra é repartida.
    const sobra = (pares.reduce((s, p) => s + p.giro, 0) * passo - VOLTA) / n
    const degrau = (pares.reduce((s, p) => s + p.dy, 0) * passo) / n
    const inicio: Pose[] = [{ centro: 0, altura: 0, x: 0, tamanho: 0, giro: 0 }]
    for (let i = 0; i < n - 1; i++) inicio.push({ centro: inicio[i]!.centro + pares[i]!.giro * passo - sobra, altura: inicio[i]!.altura + pares[i]!.dy * passo - degrau, x: 0, tamanho: 0, giro: 0 })
    const r = await refinar(vistas, c.ordem, inicio, c.geral, [[115, 1.5, 18]])
    if (!eleito || r.nota > eleito.r.nota) eleito = { r, ordem: c.ordem, inicio, base: c.geral }
  }
  const { r, ordem, inicio, base } = eleito!
  const { poses, geral, confianca } = await refinar(vistas, ordem, inicio, base, [[230, 1, 18], [460, 0.5, 18]], r.vetor)
  const ajustes: Ajuste[] = []
  ordem.forEach((i, p) => (ajustes[i] = corrigir(vistas[i]!.ajuste, poses[p]!, geral.curva)))
  return { k: geral.k, mira: geral.mira, ordem, centros: poses.map((p) => p.centro), alturas: poses.map((p) => p.altura), ajustes, confianca }
}

interface Luz {
  /** Diferença de exposição e cor de cada foto, em logaritmo. */
  ganhos: [number, number, number][]
  /** A mesma sombra em todas as fotos: mais claro de um lado e escuro nas bordas. */
  lado: number
  borda: number
}

const mediana = (l: number[]) => (l.length === 0 ? 0 : l.sort((a, b) => a - b)[Math.floor(l.length / 2)]!)

/**
 * A luz fica parada e a lata gira, então toda foto tem a mesma sombra. Comparando
 * o mesmo trecho visto pela direita de uma foto e pela esquerda da outra, dá para
 * separar o que é sombra do que é tinta.
 */
function medirLuz(vistas: readonly Vista[], e: Encaixe): Luz {
  const passo = 1 * GRAU
  const tiras = vistas.map((v) => abrirTira(reduzir(v, 115), e, passo))
  const n = e.ordem.length
  const saltos: [number, number, number][] = []
  const inclinacoes: number[] = []
  const giros: number[] = []
  for (let p = 0; p < n; p++) {
    const q = (p + 1) % n
    const [a, b] = [tiras[e.ordem[p]!]!, tiras[e.ordem[q]!]!]
    const giro = (q === 0 ? VOLTA : e.centros[q]!) - e.centros[p]!
    const desloca = giro / passo
    const dy = Math.round((e.alturas[q]! - e.alturas[p]!) / passo)
    const meio = (a.colunas - 1) / 2
    const canais: [number[], number[], number[]] = [[], [], []]
    const pontos: [number, number][] = []
    for (let d = -16; d <= 16; d++) {
      const xa = Math.round(meio + desloca / 2 + d)
      const xb = Math.round(meio - desloca / 2 + d)
      if (xa >= a.colunas || xb < 0) continue
      const coluna: number[] = []
      for (let y = Math.max(2, 2 - dy); y < Math.min(a.linhas, a.linhas - dy) - 2; y++) {
        const i = (y * a.colunas + xa) * 3
        const j = ((y + dy) * b.colunas + xb) * 3
        for (let c = 0; c < 3; c++) {
          const v = Math.log((a.cor[i + c]! + 8) / (b.cor[j + c]! + 8))
          canais[c]!.push(v)
          coluna.push(v)
        }
      }
      pontos.push([d * passo, mediana(coluna)])
    }
    saltos.push(canais.map(mediana) as [number, number, number])
    giros.push(giro)
    const mx = pontos.reduce((s, [x]) => s + x, 0) / pontos.length
    const my = pontos.reduce((s, [, y]) => s + y, 0) / pontos.length
    const sxx = pontos.reduce((s, [x]) => s + (x - mx) ** 2, 0)
    inclinacoes.push(sxx > 0 ? pontos.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / sxx / (2 * giro) : 0)
  }
  const lado = [0, 1, 2].map((c) => saltos.reduce((s, v) => s + v[c]!, 0)).reduce((s, v) => s + v, 0) / 3 / VOLTA
  const ganhos: [number, number, number][] = [[0, 0, 0]]
  for (let p = 0; p < n - 1; p++) {
    ganhos.push([0, 1, 2].map((c) => {
      // Cor que não fecha a volta é erro de medida: também é repartida.
      const resto = saltos.reduce((s, v) => s + v[c]!, 0) / VOLTA
      return Math.max(-0.8, Math.min(0.8, ganhos[p]![c]! - saltos[p]![c]! + resto * giros[p]!))
    }) as [number, number, number])
  }
  return { ganhos, lado: Math.max(-0.5, Math.min(0.5, lado)), borda: Math.max(-0.6, Math.min(0.3, mediana(inclinacoes))) }
}

/** Largura da passagem entre duas fotos. Estreita, para não aparecer letra dobrada. */
const PASSAGEM = 1.6 * GRAU

export async function costurar(fotos: readonly Vista[], e: Encaixe, largura: number): Promise<Rotulo> {
  const vistas = fotos.map((v, i) => ({ ...v, ajuste: e.ajustes[i]! }))
  const altura = Math.round(largura * 0.64)
  const dados = new Uint8ClampedArray(largura * altura * 4)
  const luz = medirLuz(vistas, e)
  const n = e.ordem.length
  const giros = vistas.map((v) => [Math.cos(v.ajuste.giro), Math.sin(v.ajuste.giro)] as const)
  const coluna = new Float32Array(altura * 3)
  for (let x = 0; x < largura; x++) {
    const ang = ((x + 0.5) / largura - 0.5) * VOLTA
    const de = e.centros.map((c) => {
      const d = ang - c
      return d - VOLTA * Math.round(d / VOLTA)
    })
    const perto = Math.min(...de.map(Math.abs))
    const pesos = de.map((d) => Math.exp((perto - Math.abs(d)) / PASSAGEM))
    const soma = pesos.reduce((s, w) => s + (w < 0.02 ? 0 : w), 0)
    coluna.fill(0)
    for (let p = 0; p < n; p++) {
      if (pesos[p]! < 0.02) continue
      const w = pesos[p]! / soma
      const v = vistas[e.ordem[p]!]!
      const [cos, sen] = giros[e.ordem[p]!]!
      const d = de[p]!
      const sombra = luz.lado * d + luz.borda * d * d
      const g = luz.ganhos[p]!.map((q) => w * Math.exp(-q - sombra))
      const ponto = geratriz(v.ajuste, e, d)
      for (let y = 0; y < altura; y++) {
        const [px, py] = ponto(((y + 0.5) / altura - 0.5) * ALTO + e.alturas[p]!)
        const u = Math.min(v.largura - 1.001, Math.max(0, v.ajuste.x + cos * px + sen * py - 0.5))
        const t = Math.min(v.altura - 1.001, Math.max(0, v.ajuste.y - sen * px + cos * py - 0.5))
        const [ui, vi] = [Math.floor(u), Math.floor(t)]
        const [fu, fv] = [u - ui, t - vi]
        const i = (vi * v.largura + ui) * 4
        const j = i + v.largura * 4
        const [a, b, c, f] = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv]
        const q = v.dados
        coluna[y * 3]! += (q[i]! * a + q[i + 4]! * b + q[j]! * c + q[j + 4]! * f) * g[0]!
        coluna[y * 3 + 1]! += (q[i + 1]! * a + q[i + 5]! * b + q[j + 1]! * c + q[j + 5]! * f) * g[1]!
        coluna[y * 3 + 2]! += (q[i + 2]! * a + q[i + 6]! * b + q[j + 2]! * c + q[j + 6]! * f) * g[2]!
      }
    }
    for (let y = 0; y < altura; y++) {
      const o = (y * largura + x) * 4
      dados[o] = coluna[y * 3]!
      dados[o + 1] = coluna[y * 3 + 1]!
      dados[o + 2] = coluna[y * 3 + 2]!
      dados[o + 3] = 255
    }
    if (x % 256 === 255) await pausa()
  }
  return { dados, largura, altura }
}

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { abrirImagem, CORPO, desenrolar, encaixar, RAZAO, type Ajuste } from '../cena/recorte'
import { desenharLata } from '../cena/rotulo'
import { K_INICIAL, projetar } from '../cena/volta'
import type { Produto } from '../nucleo/tipos'
import { Gaveta } from './pecas'

type Amostra = Pick<Produto, 'id' | 'colecao' | 'paleta'>
const preso = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Moldura do corpo da lata dentro da área de ajuste. */
function moldura(l: number, a: number) {
  const alt = Math.min(a * 0.84, (l * 0.82 * CORPO.altura) / CORPO.largura)
  return { alt, larg: (alt * CORPO.largura) / CORPO.altura }
}

export interface Sugestao {
  largura: number
  altura: number
  ajuste: Ajuste
}

function pintar(tela: HTMLCanvasElement, img: HTMLCanvasElement, aj: Ajuste, perspectiva: boolean): void {
  const d = Math.min(2, devicePixelRatio)
  const [l, a] = [tela.clientWidth, tela.clientHeight]
  if (tela.width !== Math.round(l * d) || tela.height !== Math.round(a * d)) {
    tela.width = Math.round(l * d)
    tela.height = Math.round(a * d)
  }
  const c = tela.getContext('2d')
  if (!c) return
  const { alt, larg } = moldura(l, a)
  c.setTransform(d, 0, 0, d, 0, 0)
  c.clearRect(0, 0, l, a)
  c.save()
  c.translate(l / 2, a / 2)
  c.rotate(aj.giro)
  c.scale(larg / aj.largura, larg / aj.largura)
  c.drawImage(img, -aj.x, -aj.y)
  c.restore()

  const contorno = () => {
    if (perspectiva) {
      // De perto, o meio da lata parece mais alto que as laterais: a moldura acompanha.
      const borda = Math.acos(K_INICIAL)
      const ponto = (t: number, h: number) => {
        const [px, py] = projetar({ largura: larg, curva: aj.curva }, K_INICIAL, t * borda, h)
        c.lineTo(l / 2 + px, a / 2 + py)
      }
      const [px, py] = projetar({ largura: larg, curva: aj.curva }, K_INICIAL, -borda, -RAZAO)
      c.moveTo(l / 2 + px, a / 2 + py)
      for (let i = -24; i <= 24; i++) ponto(i / 24, -RAZAO)
      for (let i = 24; i >= -24; i--) ponto(i / 24, RAZAO)
      c.closePath()
      return
    }
    const [x, r, dobra] = [l / 2, larg / 2, Math.abs(aj.curva) * (larg / 2)]
    c.moveTo(x - r, a / 2 - alt / 2)
    c.ellipse(x, a / 2 - alt / 2, r, dobra, 0, Math.PI, 0, aj.curva > 0)
    c.lineTo(x + r, a / 2 + alt / 2)
    c.ellipse(x, a / 2 + alt / 2, r, dobra, 0, 0, Math.PI, aj.curva < 0)
    c.closePath()
  }
  c.beginPath()
  c.rect(0, 0, l, a)
  contorno()
  c.fillStyle = 'rgba(4,26,38,.62)'
  c.fill('evenodd')
  c.beginPath()
  contorno()
  c.lineWidth = 4
  c.strokeStyle = 'rgba(4,26,38,.8)'
  c.stroke()
  c.lineWidth = 2
  c.strokeStyle = '#fff'
  c.stroke()
}

interface Props {
  arquivo: Blob
  amostra: Amostra
  titulo?: string
  acao?: string
  /** A foto faz parte da volta inteira e será corrigida depois. */
  perspectiva?: boolean
  /** Encaixe da foto anterior: com o celular parado, serve para a próxima. */
  sugestao?: Sugestao | null
  aoUsar: (img: HTMLCanvasElement, aj: Ajuste) => Promise<void>
  aoFechar: () => void
}

export function Recorte({ arquivo, amostra, titulo = 'Vestir a lata', acao = 'Usar esta foto', perspectiva = false, sugestao = null, aoUsar, aoFechar }: Props) {
  const dica = useRef(sugestao).current
  const area = useRef<HTMLCanvasElement>(null)
  const previa = useRef<HTMLCanvasElement>(null)
  const dedos = useRef(new Map<number, { x: number; y: number }>())
  const [img, setImg] = useState<HTMLCanvasElement | null>(null)
  const [base, setBase] = useState(1)
  const [aj, setAj] = useState<Ajuste | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let vivo = true
    abrirImagem(arquivo).then(
      (i) => {
        if (!vivo) return
        const inicial = encaixar(i, dica?.largura === i.width && dica.altura === i.height ? dica.ajuste : undefined)
        setImg(i)
        setBase(inicial.largura)
        setAj(inicial)
      },
      (e: unknown) => vivo && setErro(e instanceof Error ? e.message : 'Esta imagem não abriu.'),
    )
    return () => {
      vivo = false
    }
  }, [arquivo, dica])

  // A área muda de tamanho com a tela: sem repintar, a foto sumiria.
  useEffect(() => {
    const el = area.current
    if (!el || !img || !aj) return
    const o = new ResizeObserver(() => pintar(el, img, aj, perspectiva))
    o.observe(el)
    return () => o.disconnect()
  }, [img, aj, perspectiva])

  useEffect(() => {
    if (!img || !aj) return
    const id = requestAnimationFrame(() => {
      const p = previa.current
      if (!p) return
      const lata = desenharLata({ ...amostra, foto: null }, 440, desenrolar(img, aj, 300))
      p.width = lata.width
      p.height = lata.height
      p.getContext('2d')?.drawImage(lata, 0, 0)
    })
    return () => cancelAnimationFrame(id)
  }, [img, aj, amostra])

  const zoom = aj ? base / aj.largura : 1
  const mudar = (f: (a: Ajuste) => Partial<Ajuste>) => setAj((a) => a && { ...a, ...f(a) })
  const largura = (v: number) => preso(v, base / 4, base * 4)
  /** Move a foto pelo mesmo tanto que o dedo andou na tela. */
  const mover = (dx: number, dy: number) => {
    const el = area.current
    if (!el || !img) return
    const { larg } = moldura(el.clientWidth, el.clientHeight)
    mudar((a) => {
      const k = a.largura / larg
      const [cos, sen] = [Math.cos(-a.giro), Math.sin(-a.giro)]
      return { x: preso(a.x - (dx * cos - dy * sen) * k, 0, img.width), y: preso(a.y - (dx * sen + dy * cos) * k, 0, img.height) }
    })
  }

  const desceu = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const moveu = (e: PointerEvent<HTMLCanvasElement>) => {
    const antes = dedos.current.get(e.pointerId)
    if (!antes) return
    const agora = { x: e.clientX, y: e.clientY }
    const outro = [...dedos.current].find(([id]) => id !== e.pointerId)?.[1]
    dedos.current.set(e.pointerId, agora)
    if (!outro) return mover(agora.x - antes.x, agora.y - antes.y)
    // Pinça: dois dedos aproximam, giram e arrastam de uma vez.
    const [v0, v1] = [{ x: antes.x - outro.x, y: antes.y - outro.y }, { x: agora.x - outro.x, y: agora.y - outro.y }]
    const razao = Math.hypot(v1.x, v1.y) / Math.max(1, Math.hypot(v0.x, v0.y))
    let giro = Math.atan2(v1.y, v1.x) - Math.atan2(v0.y, v0.x)
    if (giro > Math.PI) giro -= 2 * Math.PI
    if (giro < -Math.PI) giro += 2 * Math.PI
    mudar((a) => ({ largura: largura(a.largura / razao), giro: preso(a.giro + giro, -0.6, 0.6) }))
    mover((agora.x - antes.x) / 2, (agora.y - antes.y) / 2)
  }
  const soltou = (e: PointerEvent<HTMLCanvasElement>) => void dedos.current.delete(e.pointerId)
  const roda = (e: WheelEvent) => mudar((a) => ({ largura: largura(a.largura * Math.exp(e.deltaY * 0.001)) }))
  const tecla = (e: KeyboardEvent) => {
    const passo = e.shiftKey ? 12 : 3
    const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key]
    if (!d) return
    e.preventDefault()
    mover(d[0]!, d[1]!)
  }

  const usar = async () => {
    if (!img || !aj || salvando) return
    setSalvando(true)
    try {
      await aoUsar(img, aj)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível preparar a foto.')
      setSalvando(false)
    }
  }

  return (
    <Gaveta titulo={titulo} aoFechar={aoFechar}>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {!erro && (
        <>
          <p className="ajuda">Arraste e aproxime até a parte impressa da lata preencher a moldura. O topo e o fundo de metal ficam de fora.</p>
          <div className="recorte">
            <canvas
              ref={area}
              className="recorte-area"
              tabIndex={0}
              role="img"
              aria-label="Foto com a moldura da lata. Use as setas para mover."
              onPointerDown={desceu}
              onPointerMove={moveu}
              onPointerUp={soltou}
              onPointerCancel={soltou}
              onWheel={roda}
              onKeyDown={tecla}
            />
            <canvas ref={previa} className="recorte-previa" role="img" aria-label="Prévia da lata vestida com a foto" />
          </div>
          <div className="formulario">
            <label className="campo">
              <span>Tamanho</span>
              <input type="range" min={-2} max={2} step={0.01} value={Math.log2(zoom)} disabled={!aj} onChange={(e) => mudar(() => ({ largura: base / 2 ** Number(e.target.value) }))} />
            </label>
            <div className="dupla">
              <label className="campo">
                <span>Endireitar</span>
                <input type="range" min={-0.35} max={0.35} step={0.005} value={aj?.giro ?? 0} disabled={!aj} onChange={(e) => mudar(() => ({ giro: Number(e.target.value) }))} />
              </label>
              <label className="campo">
                <span>Curva das bordas</span>
                <input type="range" min={-0.3} max={0.3} step={0.005} value={aj?.curva ?? 0} disabled={!aj} onChange={(e) => mudar(() => ({ curva: Number(e.target.value) }))} />
              </label>
            </div>
          </div>
          <p className="ajuda">A foto fica neste aparelho, sem os dados de local da câmera.</p>
          <button type="button" className="botao-principal" disabled={!aj || salvando} onClick={() => void usar()}>
            {acao}
          </button>
        </>
      )}
    </Gaveta>
  )
}

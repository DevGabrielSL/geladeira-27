import gsap from 'gsap'
import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { avisarGesto, gesto, ouvirGesto, resistencia } from '../cena/gesto'
import { visualDe } from '../cena/fotos'
import { desenharLata } from '../cena/rotulo'
import { useLoja } from '../estado/loja'
import { paletaDe } from '../nucleo/catalogo'
import type { Produto } from '../nucleo/tipos'
import { menosMovimento, qualidadeAtual, usePreferencias, vibrar } from './preferencias'

const Cena = lazy(() => import('../cena/Cena'))

/** Se o 3D falhar, a lata 2D continua ali e o registro nem percebe. */
class Protecao extends Component<{ children: ReactNode; aoFalhar: () => void }, { falhou: boolean }> {
  override state = { falhou: false }
  static getDerivedStateFromError() {
    return { falhou: true }
  }
  override componentDidCatch() {
    this.props.aoFalhar()
  }
  override render() {
    return this.state.falhou ? null : this.props.children
  }
}

function Lata2D({ produto, oculta }: { produto: Produto; oculta: boolean }) {
  const caixa = useRef<HTMLDivElement>(null)
  const anel = useRef<SVGSVGElement>(null)
  const visual = visualDe(produto)
  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const tela = desenharLata(produto, Math.min(1100, Math.round(el.clientHeight * Math.min(2, devicePixelRatio)) || 600))
    tela.className = 'lata2d-tela'
    el.querySelector('canvas')?.remove()
    el.prepend(tela)
  }, [produto, visual])
  useEffect(
    () =>
      ouvirGesto(() => {
        if (anel.current) anel.current.style.transform = `translateX(-50%) translateY(${-gesto.puxada * 16}%) scaleY(${1 + gesto.puxada * 1.5})`
      }),
    [],
  )
  useEffect(
    () =>
      useLoja.subscribe((s, a) => {
        if (s.evento === a.evento || !s.evento || !caixa.current || menosMovimento()) return
        gesto.puxada = 0
        avisarGesto()
        if (s.evento.tipo === 'registrou' && s.evento.recipiente === 'copo') return
        const lado = s.evento.tipo === 'desfez' ? -1 : 1
        gsap
          .timeline()
          .to(caixa.current, { x: 90 * lado, opacity: 0, duration: 0.22, ease: 'power2.in' })
          .fromTo(caixa.current, { x: -90 * lado }, { x: 0, opacity: 1, duration: 0.4, ease: 'power3.out' })
      }),
    [],
  )
  return (
    <div ref={caixa} className="lata2d" data-oculta={oculta}>
      <svg ref={anel} className="anel2d" viewBox="0 0 60 22" aria-hidden>
        <ellipse cx="30" cy="12" rx="17" ry="6.5" fill="#dfe8ed" stroke="#5f7682" strokeWidth="1.2" />
        <ellipse cx="30" cy="13.500" rx="9.500" ry="3.200" fill="#7f95a1" stroke="#5f7682" strokeWidth="1" />
      </svg>
    </div>
  )
}

const CURSO = 120

export function Palco({ produto, noite, aoPuxar }: { produto: Produto; noite: boolean; aoPuxar: () => void }) {
  const prefs = usePreferencias()
  const [falhou, setFalhou] = useState(false)
  const [liberado, setLiberado] = useState(false)
  const [pronto, setPronto] = useState(false)
  const qualidade = falhou ? '2d' : qualidadeAtual(prefs)
  const toque = useRef<{ x: number; y: number; giro: number; eixo: 'x' | 'y' | null; feito: boolean; passo: number; vx: number; t: number } | null>(null)

  // O 3D só começa a baixar depois que a tela já registra.
  useEffect(() => {
    const id = setTimeout(() => setLiberado(true), 250)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => setPronto(false), [qualidade])
  const aoPronto = useCallback(() => setPronto(true), [])

  const soltarAnel = () => {
    if (gesto.puxada === 0) return
    gsap.to(gesto, { puxada: 0, duration: menosMovimento() ? 0 : 0.5, ease: 'elastic.out(1,0.4)', onUpdate: avisarGesto })
  }

  const desceu = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    gsap.killTweensOf(gesto)
    e.currentTarget.setPointerCapture(e.pointerId)
    toque.current = { x: e.clientX, y: e.clientY, giro: gesto.giro, eixo: null, feito: false, passo: 0, vx: 0, t: e.timeStamp }
  }
  const moveu = (e: PointerEvent<HTMLDivElement>) => {
    const t = toque.current
    if (!t || t.feito) return
    const dx = e.clientX - t.x
    const dy = t.y - e.clientY
    if (!t.eixo) {
      if (Math.hypot(dx, dy) < 7) return
      t.eixo = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x'
    }
    if (t.eixo === 'x') {
      const novo = t.giro + dx * 0.0105
      t.vx = (novo - gesto.giro) / Math.max(1, e.timeStamp - t.t)
      t.t = e.timeStamp
      gesto.giro = novo
      avisarGesto()
      return
    }
    const bruto = dy / CURSO
    if (bruto >= 1) {
      // Estalou: o registro começa aqui. A animação reage a ele.
      t.feito = true
      vibrar([28, 24, 70])
      aoPuxar()
      return
    }
    const passo = Math.floor(Math.max(0, bruto) * 5)
    if (passo > t.passo) vibrar(5 + passo * 2)
    t.passo = passo
    gesto.puxada = resistencia(bruto)
    avisarGesto()
  }
  const soltou = () => {
    const t = toque.current
    toque.current = null
    if (!t) return
    if (t.eixo === 'x' && Math.abs(t.vx) > 0.0004 && !menosMovimento()) {
      gsap.to(gesto, { giro: gesto.giro + t.vx * 420, duration: 1.3, ease: 'power3.out', onUpdate: avisarGesto })
    }
    if (!t.feito) soltarAnel()
  }

  const cores = paletaDe(produto).cores
  const luz = { '--luz-lata': cores[produto.colecao === 'abissal' ? 2 : 1] } as CSSProperties
  return (
    <div className="palco" style={luz}>
      <div className="reflexo" aria-hidden />
      <Lata2D produto={produto} oculta={pronto && qualidade !== '2d'} />
      {liberado && qualidade !== '2d' && (
        <div className="cena3d" data-pronta={pronto} aria-hidden>
          <Protecao aoFalhar={() => setFalhou(true)}>
            <Suspense fallback={null}>
              <Cena produto={produto} qualidade={qualidade} noite={noite} aoPronto={aoPronto} />
            </Suspense>
          </Protecao>
        </div>
      )}
      <div className="alcance" onPointerDown={desceu} onPointerMove={moveu} onPointerUp={soltou} onPointerCancel={soltou} aria-hidden />
    </div>
  )
}

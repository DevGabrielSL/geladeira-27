import gsap from 'gsap'
import { useEffect, useRef } from 'react'
import { menosMovimento } from './preferencias'

/** O número sempre ocupa a porta inteira: menos dígitos, letra mais larga. */
const larguraPara = (n: number) => {
  const larga = matchMedia('(min-width: 900px)').matches
  if (n < 10) return larga ? 150 : 138
  if (n < 100) return larga ? 112 : 58
  return n < 1000 && larga ? 68 : 50
}

export function Contador({ valor }: { valor: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const anterior = useRef(valor)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const alvo = larguraPara(valor)
    if (anterior.current === valor || menosMovimento()) {
      gsap.set(el, { '--largura': alvo, scaleY: 1 })
      anterior.current = valor
      return
    }
    const subiu = valor > anterior.current
    anterior.current = valor
    const t = gsap
      .timeline()
      .to(el, { '--largura': subiu ? Math.min(150, alvo + 30) : 50, scaleY: subiu ? 0.86 : 1.08, duration: 0.14, ease: 'power3.out' })
      .to(el, { '--largura': alvo, scaleY: 1, duration: 0.95, ease: 'elastic.out(1, 0.42)' })
    return () => void t.progress(1).kill()
  }, [valor])
  return (
    <span ref={ref} className="contador" aria-hidden data-digitos={String(valor).length}>
      {valor}
    </span>
  )
}

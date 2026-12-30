import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fotoDe, visualDe } from '../cena/fotos'
import { miniatura, miniaturaPronta } from '../cena/rotulo'
import { useLoja } from '../estado/loja'
import type { Produto } from '../nucleo/tipos'

const TRACOS = {
  copo: 'M6 4h12l-1.6 15.2a1 1 0 0 1-1 .8H8.6a1 1 0 0 1-1-.8L6 4Zm.7 6.2c2-1.2 3.6 1 5.4.2 1.700-.8 3-1.300 5.200-.4',
  ajustes: 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4.500v5M9 14.500v5',
  historico: 'M5 5v14M9 6h11M9 12h11M9 18h7',
  catalogo: 'M8 3h8v2l1.500 2v12a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V7L8 5V3Zm-1.500 7h11m-11 6h11',
  mais: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  fechar: 'M6 6l12 12M18 6 6 18',
  estrela: 'm12 4 2.400 5 5.600.700-4.100 3.800 1.100 5.500-5-2.800L7 19l1.100-5.500L4 9.700 9.600 9 12 4Z',
  editar: 'M5 19h4L19 9l-4-4L5 15v4Zm8-12 4 4',
  amigos: 'M8.5 11a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400Zm-6 8.400c0-3.200 2.700-5.200 6-5.200s6 2 6 5.200M15.500 4.900a3 3 0 0 1 0 5.900M17.200 14.500c2.500.500 4.300 2.300 4.300 4.900',
  camera: 'M4 8h3.500l1.800-3h5.400l1.800 3H20v11H4ZM12 16.500a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600Z',
  seta: 'm9 6 6 6-6 6',
  repetir: 'M5 12a7 7 0 0 1 12-5l2 2m0-5v5h-5M19 12a7 7 0 0 1-12 5l-2-2m0 5v-5h5',
} as const

export function Icone({ nome, cheio = false }: { nome: keyof typeof TRACOS; cheio?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill={cheio ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={TRACOS[nome]} />
    </svg>
  )
}

/** Gaveta: <dialog> nativo cuida de foco, Esc e do gesto de voltar do Android. */
export function Gaveta({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="gaveta"
      aria-label={titulo}
      onClose={(e) => e.target === ref.current && !ref.current.open && aoFechar()}
      onClick={(e) => e.target === ref.current && aoFechar()}
    >
      <div className="gaveta-corpo">
        <header className="gaveta-topo">
          <h2>{titulo}</h2>
          <button type="button" className="botao-icone" onClick={aoFechar} aria-label="Fechar">
            <Icone nome="fechar" />
          </button>
        </header>
        <div className="gaveta-conteudo">{children}</div>
      </div>
    </dialog>
  )
}

/** Dois botões porque o seletor de fotos do Android nem sempre oferece a câmera. */
export function EscolherFoto({ texto, camera = false, principal = false, aoEscolher }: { texto: string; camera?: boolean; principal?: boolean; aoEscolher: (f: File) => void }) {
  return (
    <label className={`${principal ? 'botao-principal' : 'botao'} arquivo`}>
      <input
        type="file"
        accept="image/*"
        {...(camera ? { capture: 'environment' as const } : {})}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = '' // permite escolher a mesma imagem de novo
          if (f) aoEscolher(f)
        }}
      />
      {texto}
    </label>
  )
}

const VAZIA = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='61' height='144'/%3E"
const fila = new Set<() => void>()

/** Uma lata por vez, entre um quadro e outro: a vitrine abre sem travar. */
function naFila(f: () => void): () => void {
  if (fila.size === 0) setTimeout(andar)
  fila.add(f)
  return () => void fila.delete(f)
}
function andar(): void {
  const [f] = fila
  if (!f) return
  fila.delete(f)
  f()
  if (fila.size > 0) setTimeout(andar)
}

export function Miniatura({ produto, alt = '' }: { produto: Pick<Produto, 'id' | 'colecao' | 'paleta' | 'foto'> & Partial<Pick<Produto, 'marca' | 'nome'>>; alt?: string }) {
  useLoja((s) => s.fotosProntas)
  const [, redesenhar] = useState(0)
  const visual = visualDe(produto)
  const url = miniaturaPronta(produto)
  useEffect(() => {
    if (miniaturaPronta(produto)) return
    return naFila(() => {
      miniatura(produto)
      redesenhar((n) => n + 1)
    })
  }, [visual]) // eslint-disable-line react-hooks/exhaustive-deps
  return <img src={url ?? VAZIA} alt={alt} data-foto={Boolean(url && fotoDe(produto))} />
}

export function Opcoes<T extends string | number>({ rotulo, valor, opcoes, aoMudar, colunas }: { colunas?: 4; rotulo: string; valor: T | null; opcoes: readonly { valor: T; texto: string }[]; aoMudar: (v: T) => void }) {
  return (
    <fieldset className="campo">
      <legend>{rotulo}</legend>
      <div className="opcoes" data-colunas={colunas}>
        {opcoes.map((o) => (
          <label key={o.valor} className="opcao">
            <input type="radio" name={rotulo} checked={valor === o.valor} onChange={() => aoMudar(o.valor)} />
            <span>{o.texto}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function lerNumero(t: string): number | null {
  const n = Number(t.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  return t.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n
}

export const dinheiro = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

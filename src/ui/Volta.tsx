import { useEffect, useMemo, useRef, useState } from 'react'
import { apagarMeta, gravarMeta, lerMeta } from '../armazem/banco'
import { abrirImagem, isolarLata, paraFoto, paraJpeg, type Ajuste } from '../cena/recorte'
import { desenharLata } from '../cena/rotulo'
import { alinhar, costurar, type Vista } from '../cena/volta'
import type { Foto, Produto } from '../nucleo/tipos'
import { EscolherFoto, Gaveta, Icone } from './pecas'
import { Recorte, type Sugestao } from './Recorte'

type Amostra = Pick<Produto, 'id' | 'colecao' | 'paleta'>
interface Tomada {
  bytes: ArrayBuffer
  ajuste: Ajuste
}
type Tomadas = (Tomada | null)[]

const LADOS = ['Frente', 'Lado direito', 'Atrás', 'Lado esquerdo'] as const
const VAZIAS: Tomadas = [null, null, null, null]
/** Abaixo disto as fotos quase não têm desenho em comum onde se encontram. */
const INCERTA = 0.18

async function montar(tomadas: Tomadas): Promise<{ rotulo: HTMLCanvasElement; confianca: number }> {
  const vistas: Vista[] = []
  for (const t of tomadas) {
    if (!t) throw new Error('Falta uma foto.')
    const img = await abrirImagem(new Blob([t.bytes], { type: 'image/jpeg' }))
    const { data } = img.getContext('2d')!.getImageData(0, 0, img.width, img.height)
    vistas.push({ dados: data, largura: img.width, altura: img.height, ajuste: t.ajuste })
  }
  const encaixe = await alinhar(vistas)
  const r = await costurar(vistas, encaixe, 2048)
  const rotulo = document.createElement('canvas')
  rotulo.width = r.largura
  rotulo.height = r.altura
  rotulo.getContext('2d')?.putImageData(new ImageData(r.dados, r.largura, r.altura), 0, 0)
  return { rotulo, confianca: encaixe.confianca }
}

/** Tira o metal que sobrou nas pontas e estica a arte até a borda. */
function aparar(rotulo: HTMLCanvasElement, topo: number, base: number): HTMLCanvasElement {
  if (topo === 0 && base === 0) return rotulo
  const t = document.createElement('canvas')
  t.width = rotulo.width
  t.height = rotulo.height
  const c = t.getContext('2d')
  if (!c) return rotulo
  c.imageSmoothingQuality = 'high'
  c.drawImage(rotulo, 0, topo * rotulo.height, rotulo.width, (1 - topo - base) * rotulo.height, 0, 0, t.width, t.height)
  return t
}

function Quadro({ tomada, nome, n, atual, aoTocar }: { tomada: Tomada | null; nome: string; n: number; atual: boolean; aoTocar: () => void }) {
  const url = useMemo(() => (tomada ? URL.createObjectURL(new Blob([tomada.bytes], { type: 'image/jpeg' })) : null), [tomada])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  return (
    <li>
      <button type="button" aria-pressed={atual} aria-label={`Foto ${n}, ${nome}: ${tomada ? 'pronta. Refazer' : 'falta tirar'}`} onClick={aoTocar}>
        {url ? <img src={url} alt="" /> : <Icone nome="camera" />}
      </button>
      <span aria-hidden>{nome}</span>
    </li>
  )
}

/** A lata pronta, que gira com o dedo para conferir cada emenda. */
function Conferir({ rotulo, amostra, topo, base, aoAparar }: { rotulo: HTMLCanvasElement; amostra: Amostra; topo: number; base: number; aoAparar: (topo: number, base: number) => void }) {
  const tela = useRef<HTMLCanvasElement>(null)
  const [giro, setGiro] = useState(0)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const t = tela.current
      if (!t) return
      const lata = desenharLata({ ...amostra, foto: null }, 640, rotulo, giro)
      t.width = lata.width
      t.height = lata.height
      t.getContext('2d')?.drawImage(lata, 0, 0)
    })
    return () => cancelAnimationFrame(id)
  }, [rotulo, amostra, giro])
  return (
    <div className="volta-pronta">
      <canvas ref={tela} role="img" aria-label="Lata pronta, com a arte real em toda a volta" />
      <label className="campo">
        <span>Girar para conferir</span>
        <input type="range" min={-0.5} max={0.5} step={0.005} value={giro} onChange={(e) => setGiro(Number(e.target.value))} />
      </label>
      <div className="dupla">
        <label className="campo">
          <span>Aparar em cima</span>
          <input type="range" min={0} max={0.08} step={0.0025} value={topo} onChange={(e) => aoAparar(Number(e.target.value), base)} />
        </label>
        <label className="campo">
          <span>Aparar embaixo</span>
          <input type="range" min={0} max={0.08} step={0.0025} value={base} onChange={(e) => aoAparar(topo, Number(e.target.value))} />
        </label>
      </div>
      <p className="ajuda">Se apareceu uma faixa de metal no topo ou na base da arte, apare até sumir.</p>
    </div>
  )
}

/** Quatro fotos em volta da lata viram o rótulo inteiro. */
export function Volta({ amostra, nome, aoUsar, aoFechar }: { amostra: Amostra; nome: string; aoUsar: (f: Foto) => void | Promise<void>; aoFechar: () => void }) {
  const chave = `volta:${amostra.id}`
  const [tomadas, setTomadas] = useState<Tomadas | null>(null)
  const [atual, setAtual] = useState(0)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [pronta, setPronta] = useState<{ rotulo: HTMLCanvasElement; confianca: number } | null>(null)
  const [anterior, setAnterior] = useState<Sugestao | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const [corte, setCorte] = useState<[number, number]>([0, 0])
  const aparado = useMemo(() => pronta && aparar(pronta.rotulo, ...corte), [pronta, corte])

  // A câmera pode derrubar o app em celular com pouca memória: as fotos feitas ficam guardadas.
  useEffect(() => {
    let vivo = true
    lerMeta<Tomadas>(chave).then(
      (g) => {
        if (!vivo) return
        const t = Array.isArray(g) && g.length === 4 ? g : VAZIAS
        setTomadas(t)
        setAtual(Math.max(0, t.findIndex((x) => !x)))
      },
      () => vivo && setTomadas(VAZIAS),
    )
    return () => {
      vivo = false
    }
  }, [chave])

  if (!tomadas) return null
  const faltam = tomadas.filter((t) => !t).length

  const juntar = async (t: Tomadas) => {
    setErro('')
    setPronta(null)
    setCorte([0, 0])
    setOcupado('Juntando as quatro fotos…')
    try {
      setPronta(await montar(t))
    } catch {
      setErro('Não deu para juntar as fotos. Refaça a que estiver mais escura ou tremida.')
    } finally {
      setOcupado('')
    }
  }

  const encaixou = async (img: HTMLCanvasElement, aj: Ajuste) => {
    setAnterior({ largura: img.width, altura: img.height, ajuste: aj })
    const { tela, ajuste } = isolarLata(img, aj)
    const novas = tomadas.map((t, i) => (i === atual ? null : t))
    novas[atual] = { bytes: await paraJpeg(tela, 0.93), ajuste }
    // Primeiro o disco: quem vê a próxima foto ser pedida já tem esta guardada.
    await gravarMeta(chave, novas).catch(() => undefined)
    setTomadas(novas)
    setPronta(null)
    setArquivo(null)
    const falta = novas.findIndex((t) => !t)
    if (falta >= 0) setAtual(falta)
    else await juntar(novas)
  }

  const usar = async () => {
    if (!aparado || ocupado) return
    setOcupado('Guardando no aparelho…')
    try {
      await aoUsar(await paraFoto(aparado, 900_000))
      await apagarMeta(chave).catch(() => undefined)
    } catch {
      setErro('Não foi possível gravar a lata neste aparelho.')
      setOcupado('')
    }
  }

  const refeita = tomadas[atual]
  return (
    <Gaveta titulo="Lata inteira" aoFechar={aoFechar}>
      <div className="formulario">
        {!pronta && (
          <>
            <p>Quatro fotos em volta da sua lata de {nome} viram o rótulo completo, com cada lado no seu lugar.</p>
            <ol className="passos">
              <li>Ponha a lata em lugar claro, sem flash e sem sol direto.</li>
              <li>Fotografe na altura do meio dela, a uns 25 cm, com a lata toda no quadro.</li>
              <li>Entre uma foto e outra, gire só a lata, um quarto de volta para a esquerda. O celular fica no mesmo lugar.</li>
            </ol>
          </>
        )}
        <ol className="volta-fotos">
          {LADOS.map((l, i) => (
            <Quadro key={l} n={i + 1} nome={l} tomada={tomadas[i]!} atual={i === atual && (faltam > 0 || !pronta)} aoTocar={() => (setAtual(i), setPronta(null))} />
          ))}
        </ol>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        {ocupado && (
          <p className="volta-ocupada" role="status">
            {ocupado}
          </p>
        )}
        {pronta && aparado && (
          <>
            <Conferir rotulo={aparado} amostra={amostra} topo={corte[0]} base={corte[1]} aoAparar={(t, b) => setCorte([t, b])} />
            {pronta.confianca < INCERTA && <p role="status">As emendas podem não ter ficado certas. Gire a lata acima: se algo aparecer dobrado ou cortado, toque na foto daquele lado e refaça.</p>}
            <button type="button" className="botao-principal" disabled={Boolean(ocupado)} onClick={() => void usar()}>
              Usar esta lata
            </button>
          </>
        )}
        {!pronta && !ocupado && (
          <>
            <h3>
              Foto {atual + 1} de 4: {LADOS[atual]!.toLowerCase()}
            </h3>
            <EscolherFoto texto={refeita ? 'Refazer esta foto' : 'Fotografar'} camera principal aoEscolher={setArquivo} />
            <EscolherFoto texto="Escolher da galeria" aoEscolher={setArquivo} />
            {faltam === 0 && (
              <button type="button" className="botao" onClick={() => void juntar(tomadas)}>
                Juntar as fotos que já tirei
              </button>
            )}
          </>
        )}
        <p className="ajuda">A montagem é feita neste aparelho, sem internet. A lata fica só nele ou, se você conectar o GitHub, também no seu repositório privado.</p>
      </div>
      {arquivo && (
        <Recorte
          arquivo={arquivo}
          amostra={amostra}
          perspectiva
          titulo={`Encaixar a foto ${atual + 1}`}
          acao="Encaixou"
          sugestao={anterior}
          aoFechar={() => setArquivo(null)}
          aoUsar={encaixou}
        />
      )}
    </Gaveta>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { URL_BOLAO, useBolao } from './estado/bolao'
import { desfazer, focar, JANELA_DESFAZER, limparLotes, motor, registrar, useLoja, type PedidoRegistro } from './estado/loja'
import { trocarVersao, useVersao } from './estado/versao'
import { cafeinaPara, favoritos } from './nucleo/catalogo'
import { anoDe, diaDe, textoHora } from './nucleo/tempo'
import type { Produto, Recipiente } from './nucleo/tipos'
import { Ajustes } from './ui/Ajustes'
import { Amigos } from './ui/Amigos'
import { Catalogo } from './ui/Catalogo'
import { Contador } from './ui/Contador'
import { Formulario } from './ui/Formulario'
import { Historico } from './ui/Historico'
import { Palco } from './ui/Palco'
import { Vestir } from './ui/Vestir'
import { Icone, Miniatura } from './ui/pecas'
import { ehNoite, somDeAbrir, usePreferencias, vibrar } from './ui/preferencias'

type Aberta = 'historico' | 'catalogo' | 'amigos' | 'ajustes' | 'vestir' | { recipiente: Recipiente } | null

function useNoite(): boolean {
  const luz = usePreferencias((s) => s.luz)
  const [, relogio] = useState(0)
  useEffect(() => {
    const id = setInterval(() => relogio((n) => n + 1), 60000)
    return () => clearInterval(id)
  }, [])
  return ehNoite(luz)
}

function EstadoDaSync({ abrirAjustes }: { abrirAjustes: () => void }) {
  const sync = useLoja((s) => s.sync)
  const validade = useLoja((s) => s.conexao?.validade)
  const hoje = useLoja((s) => s.hoje)
  const dias = validade ? Math.round((Date.parse(validade) - Date.parse(hoje)) / 86400000) : null
  const [tom, texto, acao] = ((): [string, string, () => void] => {
    switch (sync.fase) {
      case 'local':
        // Usar sem conta é uma escolha, não um problema: não insiste.
        return ['neutro', 'Salvo neste aparelho', abrirAjustes]
      case 'pendente':
        return ['espera', sync.offline ? 'Sem internet. Salvo no aparelho' : 'Salvo no aparelho', () => void motor.sincronizar()]
      case 'sincronizando':
        return ['espera', 'Sincronizando', () => undefined]
      case 'erro':
        return sync.codigo === 'rede' || sync.codigo === 'conflito' || sync.codigo === 'limite'
          ? ['erro', 'Salvo no aparelho. Tentar de novo', () => void motor.sincronizar()]
          : ['erro', sync.codigo === 'token' ? 'Token recusado. Trocar' : 'Sincronização parada. Resolver', abrirAjustes]
      case 'sincronizado':
        return dias !== null && dias <= 14
          ? ['erro', dias < 0 ? 'Token expirado. Trocar' : `Token expira em ${dias} ${dias === 1 ? 'dia' : 'dias'}. Trocar`, abrirAjustes]
          : ['ok', `Sincronizado às ${textoHora(new Date(sync.em))}`, () => void motor.sincronizar()]
    }
  })()
  return (
    <button type="button" className="estado" data-tom={tom} onClick={acao}>
      <i aria-hidden />
      <span role="status">{texto}</span>
    </button>
  )
}

/** Some enquanto dá para desfazer: atualizar recarrega a tela e tiraria essa chance. */
function VersaoNova() {
  const { nova, trocando } = useVersao()
  const desfazendo = useLoja((s) => s.lotes.length > 0)
  if (!nova || desfazendo) return null
  return (
    <button type="button" className="versao-nova" aria-label="Atualizar o app, versão nova pronta" disabled={trocando} onClick={trocarVersao}>
      {trocando ? 'Atualizando' : 'Atualizar'}
    </button>
  )
}

function BarraDesfazer() {
  const lote = useLoja((s) => s.lotes.at(-1))
  useEffect(() => {
    if (!lote) return
    const id = setTimeout(limparLotes, Math.max(0, lote.ate - Date.now()) + 20)
    return () => clearTimeout(id)
  }, [lote])
  if (!lote) return null
  return (
    <div className="desfazer">
      <span role="status">{lote.texto} na geladeira</span>
      <button type="button" onClick={() => void desfazer()}>
        Desfazer
      </button>
      <i key={lote.ids[0]} aria-hidden style={{ animationDuration: `${JANELA_DESFAZER}ms` }} />
    </div>
  )
}

function Prateleira({ latas, foco }: { latas: Produto[]; foco: string }) {
  const caixa = useRef<HTMLDivElement>(null)
  // A lata em foco nunca fica escondida para fora da prateleira.
  useEffect(() => {
    const c = caixa.current
    const b = c?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (c && b && (b.offsetLeft < c.scrollLeft || b.offsetLeft + b.offsetWidth > c.scrollLeft + c.clientWidth)) c.scrollLeft = b.offsetLeft - c.clientWidth / 2 + b.offsetWidth / 2
  }, [foco, latas.length])
  return (
    <div ref={caixa} className="sabores" data-cheia={latas.length > 3} role="group" aria-label="Escolher lata">
      {latas.map((p) => (
        <button key={p.id} type="button" aria-pressed={p.id === foco} aria-label={`${p.marca} ${p.nome}`} onClick={() => focar(p.id)}>
          <Miniatura produto={p} />
        </button>
      ))}
    </div>
  )
}

export function App() {
  const { pronto, falha, modo, registros, produtos, foco, hoje, lotes } = useLoja()
  const noite = useNoite()
  const [aberta, setAberta] = useState<Aberta>(null)
  const [erro, setErro] = useState('')
  const chegou = useBolao((s) => s.chegou)

  useEffect(() => {
    if (!chegou) return
    useBolao.setState({ chegou: false })
    setAberta('amigos')
  }, [chegou])

  useEffect(() => {
    document.documentElement.dataset['luz'] = noite ? 'noite' : 'dia'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', noite ? '#0a2235' : '#dcebf1')
  }, [noite])

  const ativos = useMemo(() => {
    const favs = favoritos(produtos)
    const ids = new Set(favs.map((f) => f.id))
    return [...favs, ...produtos.filter((p) => !p.arquivadoEm && !p.excluidoEm && !ids.has(p.id))]
  }, [produtos])
  const produto = ativos.find((p) => p.id === foco) ?? ativos[0]

  const { total, deHoje, ultimo, latas } = useMemo(() => {
    const ano = anoDe()
    const vivos = registros.filter((r) => !r.excluidoEm && (modo === 'teste' || anoDe(r.consumidoEm) === ano))
    return {
      total: vivos.length,
      latas: vivos.filter((r) => r.recipiente === 'lata').length,
      deHoje: vivos.filter((r) => diaDe(r.consumidoEm) === hoje).length,
      ultimo: vivos.reduce<(typeof vivos)[number] | null>((m, r) => (!m || Date.parse(r.criadoEm) >= Date.parse(m.criadoEm) ? r : m), null),
    }
  }, [registros, modo, hoje])

  const gravar = (p: PedidoRegistro) => {
    setErro('')
    somDeAbrir()
    registrar(p).catch((e: unknown) => {
      vibrar([80, 60, 80])
      setErro(`Não registrou. ${e instanceof Error && e.message ? e.message : 'O aparelho recusou a gravação.'} Tente de novo.`)
    })
  }

  if (falha && !pronto) {
    return (
      <main className="parada">
        <h1>A porta não abriu</h1>
        <p>{falha}</p>
        <button type="button" className="botao-principal" onClick={() => location.reload()}>
          Tentar de novo
        </button>
      </main>
    )
  }

  const doUltimo = ultimo ? produtos.find((p) => p.id === ultimo.produtoId && !p.arquivadoEm) : undefined
  const mg = produto ? cafeinaPara(produto, produto.mlPadrao) : null

  return (
    <div className="geladeira">
      <div className="interior" aria-hidden>
        <div className="lampada" />
        <div className="geada" />
      </div>
      <header className="topo">
        <EstadoDaSync abrirAjustes={() => setAberta('ajustes')} />
        <div className="topo-lado">
          <VersaoNova />
          {modo === 'teste' && <span className="selo">Teste</span>}
        </div>
      </header>

      <section className="placar" aria-label="Total">
        <h1>
          <Contador valor={total} />
          <span className="sr" aria-live="polite">
            {pronto ? `${total} ${total === 1 ? 'registro' : 'registros'} ${modo === 'teste' ? 'de teste' : `em ${anoDe()}`}, ${deHoje} hoje` : 'Abrindo'}
          </span>
        </h1>
        <p className="legenda" aria-hidden>
          <span>
            {latas} {latas === 1 ? 'lata' : 'latas'} e {total - latas} {total - latas === 1 ? 'copo' : 'copos'}
            <br />
            {modo === 'teste' ? 'só para testar' : `em ${anoDe()}`}
          </span>
          <b>{deHoje} hoje</b>
        </p>
        {pronto && total === 0 && (
          <p className="dica" aria-hidden>
            Puxe o anel da lata para cima
          </p>
        )}
      </section>

      {produto && pronto ? (
        <>
          <Palco produto={produto} noite={noite} aoPuxar={() => gravar({ produto, recipiente: 'lata' })} />
          {!produto.foto && (
            <button type="button" className="vestir" aria-label="Pôr a lata real" onClick={() => setAberta('vestir')}>
              <Icone nome="camera" />
              <span>Pôr a lata real</span>
            </button>
          )}
          {ativos.length > 1 && <Prateleira latas={ativos} foco={produto.id} />}
          <div className="prateleira" aria-hidden />
          <section className="etiqueta" aria-label="Lata em foco">
            <h2>
              {produto.marca} <span>{produto.nome}</span>
            </h2>
            <p>
              {produto.mlPadrao} ml
              <br />
              {mg === null ? 'cafeína a confirmar' : mg === 0 ? 'sem cafeína' : `${produto.confirmarRotulo ? 'cerca de ' : ''}${mg} mg`}
            </p>
          </section>
          <section className="controles" aria-label="Registrar">
            <div className="acoes">
              <button type="button" className="botao-principal" onClick={() => gravar({ produto, recipiente: 'lata' })}>
                Registrar lata
              </button>
              <button type="button" className="botao-quadrado" onClick={() => setAberta({ recipiente: 'copo' })}>
                <Icone nome="copo" />
                Copo
              </button>
              <button type="button" className="botao-quadrado" onClick={() => setAberta({ recipiente: 'lata' })}>
                <Icone nome="mais" />
                Detalhes
              </button>
            </div>
            <div className="rodape-acoes">
              {erro || falha ? (
                <p className="erro" role="alert">
                  {erro || falha}
                </p>
              ) : lotes.length > 0 ? (
                <BarraDesfazer />
              ) : ultimo && doUltimo ? (
                <button type="button" className="repetir" onClick={() => gravar({ produto: doUltimo, recipiente: ultimo.recipiente, ml: ultimo.ml, preco: ultimo.preco })}>
                  <Icone nome="repetir" />
                  <span>
                    Repetir último: {ultimo.recipiente} de {doUltimo.marca} {doUltimo.nome}, {ultimo.ml} ml
                  </span>
                </button>
              ) : null}
            </div>
          </section>
        </>
      ) : (
        <div className="palco" />
      )}

      <nav className="gavetas" aria-label="Gavetas" data-quatro={Boolean(URL_BOLAO)}>
        <button type="button" onClick={() => setAberta('historico')}>
          <Icone nome="historico" />
          Histórico
        </button>
        <button type="button" onClick={() => setAberta('catalogo')}>
          <Icone nome="catalogo" />
          Catálogo
        </button>
        {URL_BOLAO && (
          <button type="button" onClick={() => setAberta('amigos')}>
            <Icone nome="amigos" />
            Amigos
          </button>
        )}
        <button type="button" onClick={() => setAberta('ajustes')}>
          <Icone nome="ajustes" />
          Ajustes
        </button>
      </nav>

      {aberta === 'historico' && <Historico aoFechar={() => setAberta(null)} />}
      {aberta === 'catalogo' && <Catalogo aoFechar={() => setAberta(null)} />}
      {aberta === 'vestir' && produto && <Vestir key={produto.id} produto={produto} aoFechar={() => setAberta(null)} />}
      {aberta === 'amigos' && <Amigos aoFechar={() => setAberta(null)} />}
      {aberta === 'ajustes' && <Ajustes aoFechar={() => setAberta(null)} />}
      {aberta && typeof aberta === 'object' && produto && <Formulario inicial={{ produtoId: produto.id, recipiente: aberta.recipiente }} aoFechar={() => setAberta(null)} />}
    </div>
  )
}

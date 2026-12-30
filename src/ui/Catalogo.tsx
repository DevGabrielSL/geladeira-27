import { useMemo, useState, type FormEvent } from 'react'
import { criarProduto, editarProduto, focar, useLoja, type DadosProduto } from '../estado/loja'
import { cafeinaPara, favoritos, PALETAS, paletaDe } from '../nucleo/catalogo'
import type { Colecao, Foto, Produto } from '../nucleo/tipos'
import { desenrolar, paraFoto } from '../cena/recorte'
import { EscolherFoto, Gaveta, Icone, lerNumero, Miniatura, Opcoes } from './pecas'
import { Recorte } from './Recorte'
import { LARGURA_FRENTE } from './Vestir'
import { Volta } from './Volta'
import { Vitrine } from './Vitrine'

function Ficha({ produto, aoFechar }: { produto: Produto | null; aoFechar: () => void }) {
  const [marca, setMarca] = useState(produto?.marca ?? 'Monster')
  const [nome, setNome] = useState(produto?.nome ?? '')
  const [colecao, setColecao] = useState<Colecao>(produto?.colecao ?? 'abissal')
  const [paleta, setPaleta] = useState(produto?.paleta ?? 'coral')
  const [ml, setMl] = useState(String(produto?.mlPadrao ?? 473))
  // Rótulos no Brasil informam cafeína por porção de 200 ml.
  const [cafeina, setCafeina] = useState(produto?.cafeinaPor100ml == null ? '' : String(Math.round(produto.cafeinaPor100ml * 20) / 10).replace('.', ','))
  const [conferido, setConferido] = useState(produto ? !produto.confirmarRotulo : false)
  const [erro, setErro] = useState('')
  const [foto, setFoto] = useState<string | null>(produto?.foto ?? null)
  const [nova, setNova] = useState<Foto | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [inteira, setInteira] = useState(false)

  const mudarMarca = (m: string) => {
    setMarca(m)
    if (produto) return
    const c: Colecao | null = /monster/i.test(m) ? 'abissal' : /baly/i.test(m) ? 'frequencia' : null
    if (c && c !== colecao) mudarColecao(c)
  }
  const mudarColecao = (c: Colecao) => {
    setColecao(c)
    setPaleta(PALETAS[c][1]!.id)
  }

  const volume = lerNumero(ml)
  const mg = lerNumero(cafeina)
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!marca.trim() || !nome.trim()) return setErro('Informe a marca e o sabor.')
    if (!volume || volume > 5000) return setErro('Informe um volume entre 1 e 5.000 ml.')
    if (cafeina.trim() && mg === null) return setErro('A cafeína precisa ser um número. Deixe em branco se não souber.')
    const d: DadosProduto = { marca: marca.trim(), nome: nome.trim(), colecao, paleta, mlPadrao: volume, cafeinaPor100ml: mg === null ? null : mg / 2, confirmarRotulo: !conferido, foto }
    try {
      if (produto) await editarProduto(produto.id, d, nova)
      else focar((await criarProduto(d, nova)).id)
      aoFechar()
    } catch {
      setErro('Não foi possível gravar neste aparelho.')
    }
  }
  const id = produto?.id ?? 'novo-produto'
  const amostra = useMemo(() => ({ id, colecao, paleta }), [id, colecao, paleta])
  const atual = paletaDe({ colecao, paleta: produto?.paleta ?? '' })
  const paletas = PALETAS[colecao].some((p) => p.id === atual.id) ? PALETAS[colecao] : [atual, ...PALETAS[colecao]]
  return (
    <Gaveta titulo={produto ? 'Editar produto' : 'Novo produto'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        <div className="ficha-topo">
          <Miniatura produto={{ ...amostra, marca: marca.trim(), nome: nome.trim(), foto }} alt="Prévia do rótulo" />
          <div>
            <label className="campo">
              <span>Marca</span>
              <input value={marca} maxLength={40} onChange={(e) => mudarMarca(e.target.value)} />
            </label>
            <label className="campo">
              <span>Sabor</span>
              <input value={nome} maxLength={40} onChange={(e) => setNome(e.target.value)} />
            </label>
          </div>
        </div>
        <fieldset className="campo">
          <legend>Rótulo com a arte real</legend>
          <button type="button" className="botao" onClick={() => setInteira(true)}>
            Lata inteira, com 4 fotos
          </button>
          <div className="botoes">
            <EscolherFoto texto="Fotografar a lata" camera aoEscolher={setArquivo} />
            <EscolherFoto texto="Escolher imagem" aoEscolher={setArquivo} />
            {foto && (
              <button
                type="button"
                className="botao-texto"
                onClick={() => {
                  setFoto(null)
                  setNova(null)
                }}
              >
                Voltar ao desenho
              </button>
            )}
          </div>
          <p className="ajuda">{foto ? 'A lata usa a sua foto. O desenho abaixo só aparece se ela faltar.' : 'Com quatro fotos, a lata fica igual em toda a volta. Com uma, só a frente. Elas ficam neste aparelho.'}</p>
        </fieldset>
        <Opcoes rotulo="Coleção do rótulo" valor={colecao} opcoes={[{ valor: 'abissal', texto: 'Abissal' }, { valor: 'frequencia', texto: 'Frequência' }]} aoMudar={mudarColecao} />
        <fieldset className="campo">
          <legend>Paleta</legend>
          <div className="trilho">
            {paletas.map((p) => (
              <label key={p.id} className="lata-opcao">
                <input type="radio" name="paleta" checked={paleta === p.id} onChange={() => setPaleta(p.id)} />
                <span>
                  <Miniatura produto={{ ...amostra, paleta: p.id }} />
                  {p.nome}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="dupla">
          <label className="campo">
            <span>Volume da lata (ml)</span>
            <input inputMode="numeric" value={ml} onChange={(e) => setMl(e.target.value)} />
          </label>
          <label className="campo">
            <span>Cafeína por 200 ml (mg)</span>
            <input inputMode="decimal" value={cafeina} onChange={(e) => setCafeina(e.target.value)} placeholder="Não sei" />
          </label>
        </div>
        <label className="marcar">
          <input type="checkbox" checked={conferido} onChange={(e) => setConferido(e.target.checked)} />
          <span>Conferi estes valores no rótulo</span>
        </label>
        <p className="ajuda">{mg !== null && volume ? `A lata inteira tem cerca de ${cafeinaPara({ cafeinaPor100ml: mg / 2 }, volume)} mg.` : 'Sem o valor, os totais aparecem como “pelo menos”.'} Mudanças valem só para novos registros.</p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao-principal">Salvar produto</button>
      </form>
      {arquivo && (
        <Recorte
          arquivo={arquivo}
          amostra={amostra}
          aoFechar={() => setArquivo(null)}
          aoUsar={async (img, aj) => {
            const f = await paraFoto(desenrolar(img, aj, LARGURA_FRENTE))
            setNova(f)
            setFoto(f.id)
            setArquivo(null)
          }}
        />
      )}
      {inteira && (
        <Volta
          amostra={amostra}
          nome={`${marca.trim()} ${nome.trim()}`.trim() || 'energético'}
          aoFechar={() => setInteira(false)}
          aoUsar={(f) => {
            setNova(f)
            setFoto(f.id)
            setInteira(false)
          }}
        />
      )}
    </Gaveta>
  )
}

export function Catalogo({ aoFechar }: { aoFechar: () => void }) {
  const produtos = useLoja((s) => s.produtos)
  const [ficha, setFicha] = useState<Produto | 'novo' | null>(null)
  const [vitrine, setVitrine] = useState(false)
  const favs = favoritos(produtos)
  const vivos = produtos.filter((p) => !p.excluidoEm).sort((a, b) => Number(Boolean(a.arquivadoEm)) - Number(Boolean(b.arquivadoEm)) || `${a.marca}${a.nome}`.localeCompare(`${b.marca}${b.nome}`, 'pt-BR'))
  return (
    <Gaveta titulo="Catálogo" aoFechar={aoFechar}>
      <button type="button" className="botao-principal" onClick={() => setVitrine(true)}>
        Sabores do Brasil
      </button>
      <p className="ajuda">Os dois primeiros favoritos viram atalhos ao segurar o ícone do app.</p>
      <ul>
        {vivos.map((p) => {
          const mg = cafeinaPara(p, p.mlPadrao)
          const n = favs.findIndex((f) => f.id === p.id)
          return (
            <li key={p.id} className="linha" data-apagada={Boolean(p.arquivadoEm)}>
              <Miniatura produto={p} />
              <div>
                <b>
                  {p.marca} {p.nome}
                </b>
                <span>
                  {p.mlPadrao} ml · {mg === null ? 'cafeína não informada' : mg === 0 ? 'sem cafeína' : `cerca de ${mg} mg`}
                </span>
                {p.confirmarRotulo && <em>Confirmar no rótulo</em>}
              </div>
              {p.arquivadoEm ? (
                <button type="button" className="botao-texto" onClick={() => void editarProduto(p.id, { arquivadoEm: null })}>
                  Reativar
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="botao-icone"
                    aria-pressed={n >= 0}
                    aria-label={n >= 0 ? `${p.marca} ${p.nome}: ${n + 1}º favorito. Remover` : `Favoritar ${p.marca} ${p.nome}`}
                    onClick={() => void editarProduto(p.id, { favoritoEm: n >= 0 ? null : new Date().toISOString() })}
                  >
                    <Icone nome="estrela" cheio={n >= 0} />
                  </button>
                  <button type="button" className="botao-icone" aria-label={`Editar ${p.marca} ${p.nome}`} onClick={() => setFicha(p)}>
                    <Icone nome="editar" />
                  </button>
                  {vivos.filter((x) => !x.arquivadoEm).length > 1 && (
                    <button type="button" className="botao-icone" aria-label={`Arquivar ${p.marca} ${p.nome}`} onClick={() => void editarProduto(p.id, { arquivadoEm: new Date().toISOString(), favoritoEm: null })}>
                      <Icone nome="fechar" />
                    </button>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
      <button type="button" className="botao" onClick={() => setFicha('novo')}>
        Novo produto
      </button>
      {vitrine && <Vitrine aoFechar={() => setVitrine(false)} />}
      {ficha && <Ficha produto={ficha === 'novo' ? null : ficha} aoFechar={() => setFicha(null)} />}
    </Gaveta>
  )
}

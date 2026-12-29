import { useState, type FormEvent } from 'react'
import { miniatura } from '../cena/rotulo'
import { criarProduto, editarProduto, focar, useLoja, type DadosProduto } from '../estado/loja'
import { cafeinaPara, favoritos, PALETAS } from '../nucleo/catalogo'
import type { Colecao, Produto } from '../nucleo/tipos'
import { Gaveta, Icone, lerNumero, Opcoes } from './pecas'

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
    const d: DadosProduto = { marca: marca.trim(), nome: nome.trim(), colecao, paleta, mlPadrao: volume, cafeinaPor100ml: mg === null ? null : mg / 2, confirmarRotulo: !conferido }
    try {
      if (produto) await editarProduto(produto.id, d)
      else focar((await criarProduto(d)).id)
      aoFechar()
    } catch {
      setErro('Não foi possível gravar neste aparelho.')
    }
  }
  const amostra = { id: produto?.id ?? 'novo-produto', colecao, paleta }
  return (
    <Gaveta titulo={produto ? 'Editar produto' : 'Novo produto'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        <div className="ficha-topo">
          <img src={miniatura(amostra)} alt="Prévia do rótulo" />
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
        <Opcoes rotulo="Coleção do rótulo" valor={colecao} opcoes={[{ valor: 'abissal', texto: 'Abissal' }, { valor: 'frequencia', texto: 'Frequência' }]} aoMudar={mudarColecao} />
        <fieldset className="campo">
          <legend>Paleta</legend>
          <div className="trilho">
            {PALETAS[colecao].map((p) => (
              <label key={p.id} className="lata-opcao">
                <input type="radio" name="paleta" checked={paleta === p.id} onChange={() => setPaleta(p.id)} />
                <span>
                  <img src={miniatura({ ...amostra, paleta: p.id })} alt="" />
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
    </Gaveta>
  )
}

export function Catalogo({ aoFechar }: { aoFechar: () => void }) {
  const produtos = useLoja((s) => s.produtos)
  const [ficha, setFicha] = useState<Produto | 'novo' | null>(null)
  const favs = favoritos(produtos)
  const vivos = produtos.filter((p) => !p.excluidoEm).sort((a, b) => Number(Boolean(a.arquivadoEm)) - Number(Boolean(b.arquivadoEm)) || `${a.marca}${a.nome}`.localeCompare(`${b.marca}${b.nome}`, 'pt-BR'))
  return (
    <Gaveta titulo="Catálogo" aoFechar={aoFechar}>
      <p className="ajuda">Os dois primeiros favoritos viram atalhos ao segurar o ícone do app.</p>
      <ul>
        {vivos.map((p) => {
          const mg = cafeinaPara(p, p.mlPadrao)
          const n = favs.findIndex((f) => f.id === p.id)
          return (
            <li key={p.id} className="linha" data-apagada={Boolean(p.arquivadoEm)}>
              <img src={miniatura(p)} alt="" />
              <div>
                <b>
                  {p.marca} {p.nome}
                </b>
                <span>
                  {p.mlPadrao} ml · {mg === null ? 'cafeína não informada' : `cerca de ${mg} mg`}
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
      <button type="button" className="botao-principal" onClick={() => setFicha('novo')}>
        Novo produto
      </button>
      {ficha && <Ficha produto={ficha === 'novo' ? null : ficha} aoFechar={() => setFicha(null)} />}
    </Gaveta>
  )
}

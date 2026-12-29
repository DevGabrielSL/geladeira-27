import { useState, type FormEvent } from 'react'
import { miniatura } from '../cena/rotulo'
import { editar, registrar, useLoja } from '../estado/loja'
import { cafeinaPara, VOLUMES } from '../nucleo/catalogo'
import { deCampoLocal, isoSaoPaulo, paraCampoLocal } from '../nucleo/tempo'
import type { Produto, Recipiente, Registro } from '../nucleo/tipos'
import { Gaveta, Icone, lerNumero, Opcoes } from './pecas'

/** Serve para registrar com detalhes e para editar um registro existente. */
export function Formulario({ aoFechar, registro, inicial }: { aoFechar: () => void; registro?: Registro; inicial?: { produtoId: string; recipiente: Recipiente } }) {
  const todos = useLoja((s) => s.produtos)
  const modo = useLoja((s) => s.modo)
  const produtos = todos.filter((p) => (!p.arquivadoEm && !p.excluidoEm) || p.id === registro?.produtoId)
  const [produtoId, setProdutoId] = useState(registro?.produtoId ?? inicial?.produtoId ?? produtos[0]?.id ?? '')
  const produto = produtos.find((p) => p.id === produtoId)
  const [recipiente, setRecipiente] = useState<Recipiente>(registro?.recipiente ?? inicial?.recipiente ?? 'lata')
  const [ml, setMl] = useState(String(registro?.ml ?? (inicial?.recipiente === 'copo' ? 250 : (produto?.mlPadrao ?? 473))))
  const [quantidade, setQuantidade] = useState(1)
  const [preco, setPreco] = useState(registro?.preco == null ? '' : String(registro.preco).replace('.', ','))
  const [quando, setQuando] = useState(registro ? paraCampoLocal(registro.consumidoEm) : '')
  const [nota, setNota] = useState(registro?.nota ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const volume = lerNumero(ml)
  const cafeina = produto && volume ? cafeinaPara(produto, volume) : null

  const escolherRecipiente = (r: Recipiente) => {
    setRecipiente(r)
    if (!registro) setMl(String(r === 'copo' ? 250 : (produto?.mlPadrao ?? 473)))
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (salvando) return
    if (!produto) return setErro('Escolha um produto.')
    if (!volume || volume > 5000) return setErro('Informe um volume entre 1 e 5.000 ml.')
    const valor = lerNumero(preco)
    if (preco.trim() && valor === null) return setErro('O preço precisa ser um número, como 9,90.')
    const data = quando ? deCampoLocal(quando) : null
    if (quando && !data) return setErro('A data não é válida.')
    setSalvando(true)
    try {
      if (registro) {
        const mesmaBase = registro.produtoId === produto.id && registro.ml === volume
        await editar(registro.id, {
          produtoId: produto.id,
          recipiente,
          ml: volume,
          cafeinaMg: mesmaBase ? registro.cafeinaMg : cafeina,
          preco: valor,
          nota: nota.trim(),
          // Sem mexer no horário, os segundos originais ficam como estavam.
          ...(data && quando !== paraCampoLocal(registro.consumidoEm) ? { consumidoEm: isoSaoPaulo(data) } : {}),
        })
      } else {
        await registrar({ produto, recipiente, ml: volume, quantidade, preco: valor, nota, ...(data ? { consumidoEm: data } : {}) })
      }
      aoFechar()
    } catch (x) {
      setErro(x instanceof Error && x.message ? x.message : 'Não foi possível gravar neste aparelho.')
      setSalvando(false)
    }
  }

  return (
    <Gaveta titulo={registro ? 'Editar registro' : 'Novo registro'} aoFechar={aoFechar}>
      <form onSubmit={(e) => void enviar(e)} className="formulario" noValidate>
        <fieldset className="campo">
          <legend>Produto</legend>
          <div className="trilho">
            {produtos.map((p: Produto) => (
              <label key={p.id} className="lata-opcao">
                <input type="radio" name="produto" checked={p.id === produtoId} onChange={() => setProdutoId(p.id)} />
                <span>
                  <img src={miniatura(p)} alt="" />
                  <b>{p.marca}</b>
                  {p.nome}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Opcoes rotulo="Recipiente" valor={recipiente} opcoes={[{ valor: 'lata', texto: 'Lata' }, { valor: 'copo', texto: 'Copo' }]} aoMudar={escolherRecipiente} />
        <Opcoes colunas={4} rotulo="Volume" valor={VOLUMES.find((v) => v === volume) ?? null} opcoes={VOLUMES.map((v) => ({ valor: v, texto: `${v} ml` }))} aoMudar={(v) => setMl(String(v))} />
        <div className="dupla">
          <label className="campo">
            <span>Outro volume (ml)</span>
            <input inputMode="numeric" value={ml} onChange={(e) => setMl(e.target.value)} />
          </label>
          <label className="campo">
            <span>Preço unitário (R$)</span>
            <input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="Opcional" />
          </label>
        </div>
        <label className="campo">
          <span>Data e hora {registro ? '' : '(em branco = agora)'}</span>
          <input type="datetime-local" value={quando} max={paraCampoLocal(new Date())} {...(modo === 'real' ? { min: '2027-01-01T00:00' } : {})} onChange={(e) => setQuando(e.target.value)} />
        </label>
        <label className="campo">
          <span>Nota</span>
          <input value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Opcional" />
        </label>
        {!registro && (
          <div className="campo">
            <span id="qtd">Quantidade</span>
            <div className="passo" role="group" aria-labelledby="qtd">
              <button type="button" className="botao-icone" onClick={() => setQuantidade((q) => Math.max(1, q - 1))} aria-label="Diminuir">
                <Icone nome="menos" />
              </button>
              <output aria-live="polite">{quantidade}</output>
              <button type="button" className="botao-icone" onClick={() => setQuantidade((q) => Math.min(24, q + 1))} aria-label="Aumentar">
                <Icone nome="mais" />
              </button>
            </div>
          </div>
        )}
        <p className="ajuda">
          {cafeina === null ? 'Cafeína não informada para este produto.' : `Cerca de ${cafeina * quantidade} mg de cafeína.`}
          {produto?.confirmarRotulo ? ' Confirme no rótulo e ajuste no catálogo.' : ''}
        </p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao-principal" disabled={salvando}>
          {registro ? 'Salvar alterações' : quantidade > 1 ? `Registrar ${quantidade} ${recipiente === 'lata' ? 'latas' : 'copos'}` : `Registrar ${recipiente}`}
        </button>
      </form>
    </Gaveta>
  )
}

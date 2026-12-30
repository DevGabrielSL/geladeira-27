import { useState } from 'react'
import { editarProduto, focar, porNaGeladeira, useLoja } from '../estado/loja'
import { SABORES } from '../nucleo/catalogo'
import type { Produto } from '../nucleo/tipos'
import { Gaveta, Miniatura } from './pecas'

/** Prateleiras de mercado: tocar numa lata a põe na geladeira ou a tira dela. */
export function Vitrine({ aoFechar }: { aoFechar: () => void }) {
  const produtos = useLoja((s) => s.produtos)
  const [aviso, setAviso] = useState('')
  const ativos = new Map(produtos.filter((p) => !p.arquivadoEm && !p.excluidoEm).map((p) => [p.id, p]))

  const alternar = async (modelo: Produto) => {
    const nome = `${modelo.marca} ${modelo.nome}`
    try {
      if (!ativos.has(modelo.id)) {
        await porNaGeladeira(modelo)
        focar(modelo.id)
        setAviso(`${nome} entrou na geladeira.`)
      } else if (ativos.size > 1) {
        await editarProduto(modelo.id, { arquivadoEm: new Date().toISOString(), favoritoEm: null })
        setAviso(`${nome} saiu da geladeira. Os registros continuam.`)
      } else setAviso('A geladeira precisa de pelo menos uma lata.')
    } catch {
      setAviso('Não foi possível gravar neste aparelho.')
    }
  }

  return (
    <Gaveta titulo="Sabores do Brasil" aoFechar={aoFechar}>
      <p className="ajuda">Toque para pôr na geladeira ou tirar. Os rótulos são desenhos nossos nas cores de cada sabor. Para a lata ficar igual à de verdade, use fotos da sua.</p>
      {SABORES.map((l) => (
        <fieldset key={l.titulo} className="gondola">
          <legend>{l.titulo}</legend>
          <div className="trilho">
            {l.produtos.map((m) => {
              const p = ativos.get(m.id) ?? m
              return (
                <label key={m.id} className="lata-opcao">
                  <input type="checkbox" checked={ativos.has(m.id)} onChange={() => void alternar(m)} />
                  <span>
                    <Miniatura produto={p} />
                    {p.nome}
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      ))}
      <p className="aviso-fixo" role="status">
        {aviso}
      </p>
    </Gaveta>
  )
}

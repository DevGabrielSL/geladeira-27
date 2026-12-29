import { useMemo, useState } from 'react'
import { miniatura } from '../cena/rotulo'
import { excluir, restaurar, useLoja } from '../estado/loja'
import { diaDe, textoDia, textoHora } from '../nucleo/tempo'
import type { Registro } from '../nucleo/tipos'
import { Formulario } from './Formulario'
import { dinheiro, Gaveta, Icone, Opcoes } from './pecas'

type Filtro = 'tudo' | 'lata' | 'copo' | 'excluidos'
const limpo = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Historico({ aoFechar }: { aoFechar: () => void }) {
  const registros = useLoja((s) => s.registros)
  const produtos = useLoja((s) => s.produtos)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('tudo')
  const [editando, setEditando] = useState<Registro | null>(null)
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  const dias = useMemo(() => {
    const q = limpo(busca.trim())
    const grupos = new Map<string, Registro[]>()
    const lista = registros
      .filter((r) => (filtro === 'excluidos' ? r.excluidoEm : !r.excluidoEm))
      .filter((r) => filtro === 'tudo' || filtro === 'excluidos' || r.recipiente === filtro)
      .filter((r) => {
        const p = porId.get(r.produtoId)
        return !q || limpo(`${p?.marca ?? ''} ${p?.nome ?? ''} ${r.nota}`).includes(q)
      })
      .sort((a, b) => Date.parse(b.consumidoEm) - Date.parse(a.consumidoEm))
    for (const r of lista) {
      const d = diaDe(r.consumidoEm)
      grupos.set(d, [...(grupos.get(d) ?? []), r])
    }
    return [...grupos.values()]
  }, [registros, busca, filtro, porId])

  return (
    <Gaveta titulo="Histórico" aoFechar={aoFechar}>
      <label className="campo">
        <span>Buscar por sabor ou nota</span>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <Opcoes
        rotulo="Mostrar"
        valor={filtro}
        opcoes={[{ valor: 'tudo', texto: 'Tudo' }, { valor: 'lata', texto: 'Latas' }, { valor: 'copo', texto: 'Copos' }, { valor: 'excluidos', texto: 'Excluídos' }]}
        aoMudar={setFiltro}
      />
      {dias.length === 0 && <p className="vazio">{registros.length === 0 ? 'Nada na geladeira ainda. O primeiro registro aparece aqui.' : 'Nenhum registro com esse filtro.'}</p>}
      {dias.map((dia) => (
        <section key={dia[0]!.id} className="dia">
          <h3>
            {textoDia(dia[0]!.consumidoEm)} <small>{dia.length}</small>
          </h3>
          <ul>
            {dia.map((r) => {
              const p = porId.get(r.produtoId)
              const nome = p ? `${p.marca} ${p.nome}` : 'Produto removido'
              return (
                <li key={r.id} className="linha">
                  {p && <img src={miniatura(p)} alt="" />}
                  <div>
                    <b>{nome}</b>
                    <span>
                      {textoHora(r.consumidoEm)} · {r.recipiente} de {r.ml} ml
                      {r.cafeinaMg === null ? '' : ` · ${r.cafeinaMg} mg`}
                      {r.preco === null ? '' : ` · ${dinheiro(r.preco)}`}
                    </span>
                    {r.nota && <em>{r.nota}</em>}
                  </div>
                  {r.excluidoEm ? (
                    <button type="button" className="botao-texto" onClick={() => void restaurar(r.id)}>
                      Restaurar
                    </button>
                  ) : (
                    <>
                      <button type="button" className="botao-icone" aria-label={`Editar ${nome} das ${textoHora(r.consumidoEm)}`} onClick={() => setEditando(r)}>
                        <Icone nome="editar" />
                      </button>
                      <button type="button" className="botao-icone" aria-label={`Excluir ${nome} das ${textoHora(r.consumidoEm)}`} onClick={() => void excluir(r.id)}>
                        <Icone nome="fechar" />
                      </button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {editando && <Formulario registro={editando} aoFechar={() => setEditando(null)} />}
    </Gaveta>
  )
}

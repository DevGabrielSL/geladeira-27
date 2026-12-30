import { useMemo, useState } from 'react'
import { desenrolar, paraFoto } from '../cena/recorte'
import { editarProduto } from '../estado/loja'
import type { Foto, Produto } from '../nucleo/tipos'
import { EscolherFoto, Gaveta } from './pecas'
import { Recorte } from './Recorte'
import { Volta } from './Volta'

/** Largura do rótulo de meia volta, feito com uma foto só. */
export const LARGURA_FRENTE = 896

/** Caminho curto da tela inicial: fotografar, ajustar e pronto. */
export function Vestir({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [inteira, setInteira] = useState(false)
  const [erro, setErro] = useState('')
  const { id, colecao, paleta } = produto
  const amostra = useMemo(() => ({ id, colecao, paleta }), [id, colecao, paleta])

  const usar = async (f: Foto) => {
    await editarProduto(id, { foto: f.id }, f)
    aoFechar()
  }

  return (
    <Gaveta titulo="Lata real" aoFechar={aoFechar}>
      <div className="formulario">
        <p>
          Sua lata de {produto.marca} {produto.nome} no app, com o logo e a arte de verdade.
        </p>
        <button type="button" className="botao-principal" onClick={() => setInteira(true)}>
          Lata inteira, com 4 fotos
        </button>
        <p className="ajuda">É a mais fiel: gira e mostra cada lado como na lata de verdade.</p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <h3>Só a frente, com 1 foto</h3>
        <EscolherFoto texto="Fotografar a lata" camera aoEscolher={setArquivo} />
        <EscolherFoto texto="Escolher imagem" aoEscolher={setArquivo} />
        <p className="ajuda">Mais rápido. A frente se repete atrás. A foto não vai para o site nem para o bolão.</p>
      </div>
      {inteira && <Volta amostra={amostra} nome={`${produto.marca} ${produto.nome}`} aoFechar={() => setInteira(false)} aoUsar={usar} />}
      {arquivo && (
        <Recorte
          arquivo={arquivo}
          amostra={amostra}
          aoFechar={() => setArquivo(null)}
          aoUsar={async (img, aj) => {
            const foto = await paraFoto(desenrolar(img, aj, LARGURA_FRENTE))
            await usar(foto).catch(() => {
              setArquivo(null)
              setErro('Não foi possível gravar a foto neste aparelho.')
            })
          }}
        />
      )}
    </Gaveta>
  )
}

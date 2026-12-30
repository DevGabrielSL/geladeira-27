import { useMemo, useState } from 'react'
import { editarProduto } from '../estado/loja'
import type { Foto, Produto } from '../nucleo/tipos'
import { Gaveta } from './pecas'
import { Recorte } from './Recorte'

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

/** Caminho curto da tela inicial: fotografar, ajustar e pronto. */
export function Vestir({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const { id, colecao, paleta } = produto
  const amostra = useMemo(() => ({ id, colecao, paleta }), [id, colecao, paleta])

  const usar = async (f: Foto) => {
    try {
      await editarProduto(id, { foto: f.id }, f)
      aoFechar()
    } catch {
      setArquivo(null)
      setErro('Não foi possível gravar a foto neste aparelho.')
    }
  }

  return (
    <Gaveta titulo="Logo real na lata" aoFechar={aoFechar}>
      <div className="formulario">
        <p>
          Fotografe sua lata de {produto.marca} {produto.nome} bem de frente, com luz uniforme e sem flash. A foto cobre a lata 3D, com logo e tudo.
        </p>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <EscolherFoto texto="Fotografar a lata" camera principal aoEscolher={setArquivo} />
        <EscolherFoto texto="Escolher imagem" aoEscolher={setArquivo} />
        <p className="ajuda">A foto fica neste aparelho e, se você conectou o GitHub, no seu repositório privado. Ela não vai para o bolão.</p>
      </div>
      {arquivo && <Recorte arquivo={arquivo} amostra={amostra} aoFechar={() => setArquivo(null)} aoUsar={(f) => void usar(f)} />}
    </Gaveta>
  )
}

export type Recipiente = 'lata' | 'copo'
export type Modo = 'real' | 'teste'

/** Tudo que sincroniza tem identidade, versão e exclusão lógica. */
export interface Sincronizavel {
  id: string
  criadoEm: string
  atualizadoEm: string
  excluidoEm: string | null
}

export interface Registro extends Sincronizavel {
  produtoId: string
  recipiente: Recipiente
  /** Cópias do momento do registro: mudar o catálogo não altera o passado. */
  ml: number
  cafeinaMg: number | null
  preco: number | null
  /** ISO 8601 com o fuso de São Paulo. */
  consumidoEm: string
  dispositivo: string
  nota: string
}

export type Colecao = 'abissal' | 'frequencia'

export interface Produto extends Sincronizavel {
  marca: string
  nome: string
  colecao: Colecao
  paleta: string
  mlPadrao: number
  cafeinaPor100ml: number | null
  confirmarRotulo: boolean
  favoritoEm: string | null
  arquivadoEm: string | null
}

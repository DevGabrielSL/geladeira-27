import type { Produto } from '../nucleo/tipos'

export type Imagem = HTMLCanvasElement | ImageBitmap

/** O canvas não espera a fonte: até ela chegar, o rótulo sai sem o nome. */
let letras = false
export const temLetras = () => letras
export async function prepararLetras(): Promise<void> {
  const fontes = await Promise.all([900, 650].map((peso) => document.fonts.load(`${peso} 64px "Anybody Variable"`, 'Monster ÃÇ')))
  letras = fontes.every((x) => x.length > 0)
}

/** Fotos já decodificadas, prontas para virar textura. */
const prontas = new Map<string, Imagem>()

export const temFoto = (id: string) => prontas.has(id)
export const guardarFoto = (id: string, imagem: Imagem) => void prontas.set(id, imagem)
export const fotoDe = (p: Pick<Produto, 'foto'>): Imagem | undefined => (p.foto ? prontas.get(p.foto) : undefined)

/** Muda sempre que a aparência da lata muda, inclusive quando a foto chega. */
export function visualDe(p: Pick<Produto, 'id' | 'colecao' | 'paleta' | 'foto'> & Partial<Pick<Produto, 'marca' | 'nome'>>): string {
  if (p.foto && prontas.has(p.foto)) return `${p.id}:${p.foto}`
  return `${p.id}:${p.colecao}:${p.paleta}:${letras ? `${p.marca ?? ''}|${p.nome ?? ''}` : ''}`
}

export async function decodificar(bytes: ArrayBuffer): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
}

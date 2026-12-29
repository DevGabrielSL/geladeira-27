import type { Produto } from '../nucleo/tipos'

export type Imagem = HTMLCanvasElement | ImageBitmap

/** Fotos já decodificadas, prontas para virar textura. */
const prontas = new Map<string, Imagem>()

export const temFoto = (id: string) => prontas.has(id)
export const guardarFoto = (id: string, imagem: Imagem) => void prontas.set(id, imagem)
export const fotoDe = (p: Pick<Produto, 'foto'>): Imagem | undefined => (p.foto ? prontas.get(p.foto) : undefined)

/** Muda sempre que a aparência da lata muda, inclusive quando a foto chega. */
export function visualDe(p: Pick<Produto, 'id' | 'colecao' | 'paleta' | 'foto'>): string {
  return `${p.id}:${p.colecao}:${p.paleta}:${p.foto && prontas.has(p.foto) ? p.foto : ''}`
}

export async function decodificar(bytes: ArrayBuffer): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
}

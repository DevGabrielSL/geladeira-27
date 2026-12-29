import type { Paleta } from './catalogo'
import type { Produto } from './tipos'

/**
 * Sabores vendidos no Brasil, conferidos nos sites oficiais em 29/12/2026.
 * As cores lembram cada sabor; os desenhos são nossos. A arte real só entra
 * pela foto de quem usa, que fica no repositório privado.
 */
interface Sabor {
  /** Número fixo: vira o id do produto. Nunca reaproveitar. */
  n: number
  nome: string
  cores: Paleta['cores']
  /** Cor do fundo quando o rótulo é claro ou colorido. */
  agua?: string
  /** mg por 200 ml. null = o site oficial não informa. */
  mg: number | null
  ml?: number
}

const OURO: Paleta['cores'] = ['#5a3a0a', '#c98a1e', '#ffe14a', '#fffbe0']

const MONSTER: [string, Sabor[]][] = [
  ['Monster Energy', [
    { n: 101, nome: 'Zero Sugar', cores: ['#070a06', '#2c4a0c', '#b4f52a', '#fbffe0'], mg: null },
    { n: 102, nome: 'Absolutely Zero', cores: ['#04121f', '#0f6fa8', '#7fd8ff', '#ffffff'], mg: null },
    { n: 103, nome: 'Original 269 ml', cores: ['#04100a', '#0d3a1c', '#6dff2e', '#ecffd2'], mg: null, ml: 269 },
  ]],
  ['Monster Ultra', [
    { n: 111, nome: 'Ultra White', cores: ['#4d5f6c', '#9fb2be', '#e6eff4', '#ffffff'], agua: '#eef1f3', mg: null },
    { n: 112, nome: 'Ultra Violet', cores: ['#2a1050', '#8a5ccc', '#d9c2ff', '#ffffff'], agua: '#6b3fa0', mg: null },
    { n: 113, nome: 'Ultra Watermelon', cores: ['#7a0c1e', '#2fae5a', '#ffd0cf', '#ffffff'], agua: '#f0364a', mg: null },
    { n: 114, nome: 'Ultra Peachy Keen', cores: ['#8c3b35', '#e0705f', '#ffe1d3', '#ffffff'], agua: '#f3a48f', mg: null },
    { n: 115, nome: 'Ultra Fiesta Mango', cores: ['#063f45', '#ff8a2a', '#ffd9a0', '#ffffff'], agua: '#0f8f8a', mg: null },
    { n: 116, nome: 'Ultra Strawberry Dreams', cores: ['#8a2350', '#e0558f', '#ffe0ee', '#ffffff'], agua: '#f1a9cf', mg: null },
  ]],
  ['Juice Monster', [
    { n: 121, nome: 'Mango Loco', cores: ['#0c3d66', '#f29a1c', '#ffd77a', '#fff8e0'], agua: '#2a9fe0', mg: null },
    { n: 122, nome: 'Pipeline Punch', cores: ['#8a1238', '#f58fae', '#ffd6e0', '#ffffff'], agua: '#f0567a', mg: null },
    { n: 123, nome: 'Pacific Punch', cores: ['#5c0f14', '#c8202f', '#ff9a86', '#fff6e6'], agua: '#e2d3b4', mg: null },
    { n: 124, nome: 'Khaotic', cores: ['#0d4f55', '#1fa7a3', '#a6f0e2', '#ffffff'], agua: '#ffb01f', mg: null },
    { n: 125, nome: 'Rio Punch', cores: ['#0b4a25', '#ffcf1f', '#fff3a6', '#ffffff'], agua: '#239a3f', mg: null },
  ]],
  ['Dragon Ice Tea', [
    { n: 131, nome: 'Dragon Ice Tea Limão', cores: OURO, agua: '#5dbb2a', mg: null },
    { n: 132, nome: 'Dragon Ice Tea Pêssego', cores: OURO, agua: '#f2a878', mg: null },
  ]],
]

/** Versão sem açúcar: a mesma cor dominante, aberta por faixas brancas. */
const zero = ([c0, c1, , claro]: Paleta['cores']): Paleta['cores'] => [c0, claro, c1, '#ffffff']

export const TRADICIONAL: Paleta['cores'] = ['#ffc700', '#14171c', '#ffe27a', '#fff8dc']
const TROPICAL: Paleta['cores'] = ['#ffb800', '#ff7a1a', '#2b2a2c', '#fff1c2']
const MACA: Paleta['cores'] = ['#00ac00', '#7be03a', '#0b5c14', '#eafbe6']
const MELANCIA: Paleta['cores'] = ['#e00116', '#17803a', '#ff6a70', '#fff0ee']
const MORANGO: Paleta['cores'] = ['#ff6a00', '#e51d0b', '#ffb066', '#fff0e2']
const UVA: Paleta['cores'] = ['#71ac00', '#cfe03a', '#3f6606', '#f6fbd6']
const AMORA: Paleta['cores'] = ['#9c00ff', '#3d2a56', '#2fbf8f', '#f1e6ff']

const BALY: [string, Sabor[]][] = [
  ['Baly', [
    { n: 201, nome: 'Tropical', cores: TROPICAL, mg: 64 },
    { n: 202, nome: 'Maçã Verde', cores: MACA, mg: 64 },
    { n: 203, nome: 'Melancia', cores: MELANCIA, mg: 64 },
    { n: 204, nome: 'Morango e Pêssego', cores: MORANGO, mg: 64 },
    { n: 205, nome: 'Coco e Açaí', cores: ['#00a7d3', '#4b2a63', '#dfe7ea', '#ffffff'], mg: 64 },
    { n: 206, nome: 'Uva Verde', cores: UVA, mg: 64 },
    { n: 207, nome: 'Abacaxi com Hortelã', cores: ['#ffc700', '#01a89c', '#00655e', '#fffbe0'], mg: 64 },
    { n: 208, nome: 'Amora com Hortelã', cores: AMORA, mg: 64 },
    { n: 209, nome: 'Tadaly', cores: ['#0b64d4', '#3eaef9', '#0a2f6b', '#eaf5ff'], mg: 64 },
    { n: 210, nome: 'Freegells', cores: ['#bb0007', '#f0242a', '#5c0004', '#ffe9e6'], mg: 64 },
    { n: 211, nome: 'Summer Loko', cores: ['#ffc700', '#1a77aa', '#41b8d8', '#fff7dc'], mg: 64 },
    // O texto do site fala em 20% a mais de cafeína, mas a tabela repete 64 mg.
    { n: 212, nome: 'Redragon', cores: ['#e00d18', '#1a1214', '#ff5a5f', '#ffe9e6'], mg: null },
  ]],
  ['Baly sem açúcar', [
    { n: 221, nome: 'Tradicional Sem Açúcar', cores: zero(TRADICIONAL), mg: 64 },
    { n: 222, nome: 'Tropical Sem Açúcar', cores: zero(TROPICAL), mg: 64 },
    { n: 223, nome: 'Maçã Verde Sem Açúcar', cores: zero(MACA), mg: 64 },
    { n: 224, nome: 'Melancia Sem Açúcar', cores: zero(MELANCIA), mg: 64 },
    { n: 225, nome: 'Morango e Pêssego Sem Açúcar', cores: zero(MORANGO), mg: 64 },
    { n: 226, nome: 'Uva Verde Sem Açúcar', cores: zero(UVA), mg: 64 },
    { n: 227, nome: 'Amora com Hortelã Sem Açúcar', cores: zero(AMORA), mg: 64 },
  ]],
  ['Baly Célebre, Pro e Free', [
    { n: 241, nome: 'Célebre Champagne', cores: ['#b98a25', '#dcd1b6', '#6b4b0e', '#fffaf0'], mg: 64 },
    { n: 242, nome: 'Célebre Floripa', cores: ['#f94a00', '#d1c9c1', '#8c2a00', '#fff5ec'], mg: 64 },
    { n: 243, nome: 'Célebre Caipirinha', cores: ['#003630', '#8fc63d', '#cfcac1', '#f6fbe9'], mg: 64 },
    { n: 251, nome: 'Pro Tropical', cores: ['#ffc700', '#1e1d1f', '#ff8a1a', '#ffffff'], mg: 64 },
    { n: 252, nome: 'Pro Morango e Pêssego', cores: ['#ffc700', '#c0453e', '#1e1d1f', '#fff3df'], mg: 64 },
    { n: 253, nome: 'Pro Banana', cores: ['#ffd21f', '#8a6a14', '#1e1d1f', '#fffbe0'], mg: 64 },
    // A descrição diz "sem cafeína"; a tabela do site, padrão, diz 64 mg.
    { n: 261, nome: 'Free Tradicional', cores: ['#212120', '#ffcd00', '#6c6b69', '#fff6d6'], mg: 0 },
    { n: 262, nome: 'Free Maçã Verde', cores: ['#1e2121', '#00ac00', '#686c6b', '#eafbe6'], mg: 0 },
  ]],
]

const todos = [...MONSTER, ...BALY].flatMap(([, s]) => s)

/** Paletas dos sabores, fora do seletor manual para não o encher. */
export const PALETAS_SABOR: ReadonlyMap<string, Paleta> = new Map<string, Paleta>([
  ['s200', { id: 's200', nome: 'Tradicional', cores: TRADICIONAL }],
  ...todos.map((s): [string, Paleta] => [`s${s.n}`, { id: `s${s.n}`, nome: s.nome, cores: s.cores, ...(s.agua ? { agua: s.agua } : {}) }]),
])

export interface Linha {
  titulo: string
  produtos: Produto[]
}

/** `base` traz a data antiga: qualquer edição em outro aparelho vence. */
export function linhas(base: Pick<Produto, 'criadoEm' | 'atualizadoEm' | 'excluidoEm' | 'arquivadoEm' | 'confirmarRotulo'>): Linha[] {
  const montar = (marca: string, colecao: Produto['colecao'], grupos: [string, Sabor[]][]): Linha[] =>
    grupos.map(([titulo, sabores]) => ({
      titulo,
      produtos: sabores.map((s) => ({
        ...base,
        id: `27000000-0000-4000-8000-000000000${s.n}`,
        marca,
        nome: s.nome,
        colecao,
        paleta: `s${s.n}`,
        mlPadrao: s.ml ?? 473,
        cafeinaPor100ml: s.mg === null ? null : s.mg / 2,
        favoritoEm: null,
      })),
    }))
  return [...montar('Monster', 'abissal', MONSTER), ...montar('Baly', 'frequencia', BALY)]
}

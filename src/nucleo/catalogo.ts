import { linhas, PALETAS_SABOR, type Linha } from './sabores'
import type { Colecao, Produto } from './tipos'

export interface Paleta {
  id: string
  nome: string
  /** fundo, meio, brilho, detalhe */
  cores: [string, string, string, string]
  /** Só na Abissal: cor do fundo quando o rótulo não é escuro. */
  agua?: string
}

/** Paletas originais. As cores lembram sabores; nenhum desenho reproduz uma embalagem. */
export const PALETAS: Record<Colecao, Paleta[]> = {
  abissal: [
    { id: 'fossa', nome: 'Fossa', cores: ['#040706', '#0b3018', '#6dff2e', '#ecffd2'] },
    { id: 'coral', nome: 'Coral', cores: ['#3a0d22', '#c22f4e', '#ff9d7a', '#fff0d9'] },
    { id: 'geleira', nome: 'Geleira', cores: ['#0b2f57', '#2f86c9', '#a8ecff', '#ffffff'] },
    { id: 'ambar', nome: 'Âmbar', cores: ['#40200a', '#c96a12', '#ffd35c', '#fff6cf'] },
    { id: 'anemona', nome: 'Anêmona', cores: ['#3b0f3d', '#b03a8c', '#ffa3cf', '#ffeaf4'] },
    { id: 'plancton', nome: 'Plâncton', cores: ['#123016', '#4c9a2a', '#d4f55a', '#fbffe0'] },
  ],
  frequencia: [
    { id: 'grave', nome: 'Grave', cores: ['#0a3fb8', '#ffcf1f', '#f4452f', '#fff7e2'] },
    { id: 'tropical', nome: 'Tropical', cores: ['#e8362b', '#ffb000', '#16a06a', '#fff3d6'] },
    { id: 'agudo', nome: 'Agudo', cores: ['#0f8f6b', '#d8f03c', '#ff6a3d', '#f7ffe6'] },
    { id: 'melancia', nome: 'Melancia', cores: ['#d92352', '#1f9d57', '#ffc2c7', '#fff4ef'] },
    { id: 'citrico', nome: 'Cítrico', cores: ['#ff8a00', '#ffe14a', '#2467d6', '#fffbe0'] },
    { id: 'eco', nome: 'Eco', cores: ['#0d5c7a', '#ff7f6b', '#ffd9a0', '#f4fbff'] },
  ],
}

export function paletaDe(p: Pick<Produto, 'colecao' | 'paleta'>): Paleta {
  const lista = PALETAS[p.colecao]
  return lista.find((x) => x.id === p.paleta) ?? PALETAS_SABOR.get(p.paleta) ?? lista[0]!
}

export const VOLUMES = [200, 250, 300, 473] as const

/** Data fixa e antiga: qualquer edição feita por você vence o valor inicial. */
const SEMENTE = '2026-01-01T00:00:00.000Z'
/** Valor inicial corrigido depois da primeira versão: vence a semente, perde para você. */
const SEMENTE_2 = '2026-01-02T00:00:00.000Z'

const base = {
  mlPadrao: 473,
  confirmarRotulo: true,
  arquivadoEm: null,
  criadoEm: SEMENTE,
  atualizadoEm: SEMENTE,
  excluidoEm: null,
}

/** Ids fixos: dois aparelhos novos não criam produtos repetidos. */
export const INICIAIS: Produto[] = [
  {
    ...base,
    id: '27000000-0000-4000-8000-000000000001',
    marca: 'Monster',
    nome: 'Original',
    colecao: 'abissal',
    paleta: 'fossa',
    cafeinaPor100ml: 32.5, // 65 mg por 200 ml, cerca de 154 mg na lata
    favoritoEm: '2026-01-01T00:00:00.000Z',
  },
  {
    ...base,
    id: '27000000-0000-4000-8000-000000000002',
    marca: 'Baly',
    nome: 'Tradicional',
    colecao: 'frequencia',
    paleta: 's200',
    cafeinaPor100ml: 32, // 64 mg por 200 ml, segundo balybrasil.com.br
    favoritoEm: '2026-01-01T00:00:01.000Z',
    atualizadoEm: SEMENTE_2,
  },
]

/** Tudo o que dá para pôr na geladeira com um toque. */
export const SABORES: Linha[] = linhas(base).map((l) => {
  const inicial = l.titulo === 'Monster Energy' ? INICIAIS[0] : l.titulo === 'Baly' ? INICIAIS[1] : undefined
  return inicial ? { ...l, produtos: [inicial, ...l.produtos] } : l
})

export function cafeinaPara(p: Pick<Produto, 'cafeinaPor100ml'>, ml: number): number | null {
  return p.cafeinaPor100ml === null ? null : Math.round((p.cafeinaPor100ml * ml) / 100)
}

export function favoritos(produtos: readonly Produto[]): Produto[] {
  return produtos
    .filter((p) => p.favoritoEm && !p.arquivadoEm && !p.excluidoEm)
    .sort((a, b) => Date.parse(a.favoritoEm!) - Date.parse(b.favoritoEm!) || (a.id < b.id ? -1 : 1))
}

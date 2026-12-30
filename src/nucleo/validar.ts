import type { Produto, Registro } from './tipos'

/** O id vira caminho de arquivo, então só um UUID passa. */
export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const texto = (v: unknown): v is string => typeof v === 'string'
const data = (v: unknown): v is string => texto(v) && !Number.isNaN(Date.parse(v))
const dataOuNulo = (v: unknown) => v === null || data(v)
const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const naoNegOuNulo = (v: unknown) => v === null || (numero(v) && v >= 0)

function sincronizavel(v: Record<string, unknown>): boolean {
  return texto(v['id']) && v['id'].length >= 8 && data(v['criadoEm']) && data(v['atualizadoEm']) && dataOuNulo(v['excluidoEm'])
}

export function ehRegistro(v: unknown): v is Registro {
  return (
    objeto(v) &&
    sincronizavel(v) &&
    texto(v['produtoId']) &&
    (v['recipiente'] === 'lata' || v['recipiente'] === 'copo') &&
    numero(v['ml']) &&
    v['ml'] > 0 &&
    v['ml'] <= 5000 &&
    naoNegOuNulo(v['cafeinaMg']) &&
    naoNegOuNulo(v['preco']) &&
    data(v['consumidoEm']) &&
    texto(v['dispositivo']) &&
    texto(v['nota'])
  )
}

export function ehProduto(v: unknown): v is Produto {
  return (
    objeto(v) &&
    sincronizavel(v) &&
    texto(v['marca']) &&
    texto(v['nome']) &&
    (v['colecao'] === 'abissal' || v['colecao'] === 'frequencia') &&
    texto(v['paleta']) &&
    numero(v['mlPadrao']) &&
    v['mlPadrao'] > 0 &&
    naoNegOuNulo(v['cafeinaPor100ml']) &&
    typeof v['confirmarRotulo'] === 'boolean' &&
    dataOuNulo(v['favoritoEm']) &&
    dataOuNulo(v['arquivadoEm']) &&
    (v['foto'] === undefined || v['foto'] === null || (texto(v['foto']) && UUID.test(v['foto'])))
  )
}

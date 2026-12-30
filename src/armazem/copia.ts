/** Cópia completa em um arquivo só: quem usa o app sem conta depende dela. */
import { base64ParaBytes, bytesParaBase64 } from '../nucleo/base64'
import { ANO_INICIAL, anoDe } from '../nucleo/tempo'
import type { Foto, Produto, Registro } from '../nucleo/tipos'
import { ehProduto, ehRegistro, UUID } from '../nucleo/validar'
import { gravarFoto, idsDasFotos, incorporar, todasAsFotos, todos } from './banco'

export interface Copia {
  registros: Registro[]
  registrosTeste: Registro[]
  produtos: Produto[]
  fotos: Foto[]
}

export async function gerarCopia(agora = new Date()): Promise<string> {
  const [registros, registrosTeste, produtos, fotos] = await Promise.all([todos('registros'), todos('registros_teste'), todos('produtos'), todasAsFotos()])
  return JSON.stringify({
    app: 'geladeira-27',
    versao: 2,
    exportadoEm: agora.toISOString(),
    registros,
    registrosTeste,
    produtos,
    fotos: fotos.map((f) => ({ id: f.id, jpeg: bytesParaBase64(new Uint8Array(f.bytes)) })),
  })
}

const objeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Confere tudo antes de gravar qualquer coisa: um arquivo estragado não entra pela metade. */
export function lerCopia(texto: string): Copia {
  let v: unknown
  try {
    v = JSON.parse(texto)
  } catch {
    throw new Error('Este arquivo não é uma cópia da Geladeira 27.')
  }
  if (!objeto(v) || !Array.isArray(v['registros']) || !Array.isArray(v['registrosTeste']) || !Array.isArray(v['produtos'])) {
    throw new Error('Este arquivo não é uma cópia da Geladeira 27.')
  }
  if (v['versao'] !== 1 && v['versao'] !== 2) throw new Error('Esta cópia veio de uma versão mais nova. Atualize o app e tente de novo.')
  const { registros, registrosTeste, produtos } = v
  const danificada = new Error('A cópia está danificada. Nada foi alterado neste aparelho.')
  if (!registros.every(ehRegistro) || !registrosTeste.every(ehRegistro) || !produtos.every(ehProduto)) throw danificada
  // Nada anterior a 2027 entra na contagem do ano.
  if (registros.some((r) => anoDe(r.consumidoEm) < ANO_INICIAL)) throw danificada
  const fotos = (Array.isArray(v['fotos']) ? v['fotos'] : []).map((f: unknown): Foto => {
    if (!objeto(f) || typeof f['id'] !== 'string' || !UUID.test(f['id']) || typeof f['jpeg'] !== 'string') throw danificada
    let bytes: Uint8Array<ArrayBuffer>
    try {
      bytes = base64ParaBytes(f['jpeg'])
    } catch {
      throw danificada
    }
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.length > 3_000_000) throw danificada
    return { id: f['id'], bytes: bytes.buffer, enviada: 0 }
  })
  return { registros, registrosTeste, produtos, fotos }
}

/**
 * Junta a cópia ao que já existe, pela mesma regra da sincronização: abrir a
 * mesma cópia duas vezes não duplica, e o que foi excluído continua excluído.
 */
export async function aplicarCopia(c: Copia): Promise<{ registros: number; fotos: number }> {
  const [antes, antesTeste, aqui] = await Promise.all([todos('registros'), todos('registros_teste'), idsDasFotos()])
  const tinha = new Set([...antes, ...antesTeste].map((r) => r.id))
  // As fotos entram antes dos produtos que apontam para elas.
  const novas = c.fotos.filter((f) => !aqui.includes(f.id))
  for (const f of novas) await gravarFoto(f)
  await incorporar('produtos', c.produtos, true)
  await incorporar('registros', c.registros, true)
  await incorporar('registros_teste', c.registrosTeste, true)
  return { registros: [...c.registros, ...c.registrosTeste].filter((r) => !r.excluidoEm && !tinha.has(r.id)).length, fotos: novas.length }
}

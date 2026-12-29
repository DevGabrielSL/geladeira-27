import { IDBFactory } from 'fake-indexeddb'
import { vi } from 'vitest'
import type { Registro } from '../src/nucleo/tipos'
import type { EstadoSync } from '../src/sync/motor'

export { GitHubFalso } from './githubFalso'

/** Um aparelho independente: banco e módulos próprios, mesma rede. */
export async function novoAparelho(comToken = true) {
  vi.resetModules()
  const fabrica = new IDBFactory()
  const banco = await import('../src/armazem/banco')
  const { Motor } = await import('../src/sync/motor')
  const ligar = async () => {
    globalThis.indexedDB = fabrica
    await banco.abrir()
  }
  await ligar()
  if (comToken) await banco.gravarMeta('acesso', { dono: 'alguem', repo: 'dados', token: 'token-de-teste' })
  const estados: EstadoSync[] = []
  const motor = new Motor({ aoMudarEstado: (e) => estados.push(e), aoMudarDados: () => undefined, escala: 0.001 })
  return {
    banco,
    motor,
    estados,
    ultimo: () => estados.at(-1),
    /** Fecha e reabre o banco, como matar o app e abrir de novo. */
    reabrir: async () => {
      await banco.fechar()
      await ligar()
    },
  }
}

let n = 0
export function registro(mudancas: Partial<Registro> = {}): Registro {
  n++
  const t = new Date(Date.UTC(2027, 0, 10, 15, 0, n)).toISOString()
  return {
    id: crypto.randomUUID(),
    produtoId: '27000000-0000-4000-8000-000000000001',
    recipiente: 'lata',
    ml: 473,
    cafeinaMg: 154,
    preco: null,
    consumidoEm: '2027-01-10T12:00:00.000-03:00',
    criadoEm: t,
    atualizadoEm: t,
    excluidoEm: null,
    dispositivo: 'teste-0001',
    nota: 'gelado, com açúcar',
    ...mudancas,
  }
}

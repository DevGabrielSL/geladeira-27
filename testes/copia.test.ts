import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INICIAIS } from '../src/nucleo/catalogo'
import { novoAparelho, registro } from './apoio'

const MONSTER = INICIAIS[0]!.id
beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function aparelho() {
  const a = await novoAparelho(false)
  return { ...a, copia: await import('../src/armazem/copia') }
}

async function comDados() {
  const a = await aparelho()
  const foto = { id: crypto.randomUUID(), bytes: Uint8Array.from([0xff, 0xd8, ...Array.from({ length: 70000 }, (_, i) => (i * 31) % 256)]).buffer, enviada: 0 as const }
  const [vivo, apagado, teste] = [registro(), registro({ excluidoEm: '2027-01-20T10:00:00.000Z' }), registro({ consumidoEm: '2026-12-30T12:00:00.000-03:00' })]
  await a.banco.gravarFoto(foto)
  await a.banco.alterar('produtos', MONSTER, (p) => ({ ...p, foto: foto.id, atualizadoEm: '2027-01-15T12:00:00.000Z' }))
  await a.banco.gravar('registros', [vivo, apagado])
  await a.banco.gravar('registros_teste', [teste])
  await a.banco.gravarMeta('acesso', { dono: 'alguem', repo: 'dados', token: 'segredo-do-token' })
  return { texto: await a.copia.gerarCopia(), foto, vivo, apagado, teste }
}

describe('cópia em arquivo', () => {
  it('leva registros, latas e fotos para um celular novo, e repetir não duplica', async () => {
    const d = await comDados()
    expect(d.texto).not.toContain('segredo-do-token')
    const b = await aparelho()
    expect(await b.copia.aplicarCopia(b.copia.lerCopia(d.texto))).toEqual({ registros: 2, fotos: 1 })
    expect(await b.copia.aplicarCopia(b.copia.lerCopia(d.texto))).toEqual({ registros: 0, fotos: 0 })
    expect((await b.banco.todos('registros')).map((r) => r.id).sort()).toEqual([d.vivo.id, d.apagado.id].sort())
    expect(await b.banco.todos('registros_teste')).toEqual([d.teste])
    expect((await b.banco.todos('produtos')).find((p) => p.id === MONSTER)!.foto).toBe(d.foto.id)
    expect(new Uint8Array((await b.banco.lerFoto(d.foto.id))!.bytes)).toEqual(new Uint8Array(d.foto.bytes))
    // O que entrou pela cópia fica na fila, caso o GitHub seja conectado depois.
    expect(await b.banco.contarPendentes(['registros', 'registros_teste', 'produtos'])).toBeGreaterThanOrEqual(3)
  })

  it('não ressuscita o que foi excluído depois da cópia', async () => {
    const d = await comDados()
    const b = await aparelho()
    await b.banco.gravar('registros', [{ ...d.vivo, excluidoEm: '2027-01-30T10:00:00.000Z', atualizadoEm: '2027-01-30T10:00:00.000Z' }])
    await b.copia.aplicarCopia(b.copia.lerCopia(d.texto))
    expect((await b.banco.todos('registros')).find((r) => r.id === d.vivo.id)!.excluidoEm).not.toBeNull()
  })

  it('recusa arquivo estranho, danificado ou com 2026 na contagem do ano', async () => {
    const d = await comDados()
    const { lerCopia } = (await aparelho()).copia
    const mexer = (f: (v: Record<string, any>) => void) => {
      const v = JSON.parse(d.texto) as Record<string, any>
      f(v)
      return () => lerCopia(JSON.stringify(v))
    }
    expect(() => lerCopia('oi')).toThrow('não é uma cópia')
    expect(mexer((v) => (v.versao = 9))).toThrow('versão mais nova')
    expect(mexer((v) => (v.registros[0].ml = -1))).toThrow('danificada')
    expect(mexer((v) => (v.registros[0].consumidoEm = '2026-12-31T12:00:00.000-03:00'))).toThrow('danificada')
    expect(mexer((v) => (v.fotos[0].id = '../dados/2027'))).toThrow('danificada')
    expect(mexer((v) => (v.fotos[0].jpeg = 'PHN2Zz4='))).toThrow('danificada')
  })
})

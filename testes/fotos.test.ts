import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INICIAIS, paletaDe, SABORES } from '../src/nucleo/catalogo'
import type { Foto } from '../src/nucleo/tipos'
import { ehProduto } from '../src/nucleo/validar'
import { GitHubFalso, novoAparelho, registro } from './apoio'

const MONSTER = INICIAIS[0]!.id
let gh: GitHubFalso

beforeEach(() => {
  gh = new GitHubFalso()
  vi.stubGlobal('fetch', gh.fetch)
  vi.stubGlobal('navigator', { onLine: true })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Bytes que não são texto válido: pegam qualquer conversão indevida. */
function foto(): Foto {
  return { id: crypto.randomUUID(), bytes: Uint8Array.from({ length: 5000 }, (_, i) => (i * 37) % 256).buffer, enviada: 0 }
}
type Aparelho = Awaited<ReturnType<typeof novoAparelho>>
async function vestir(a: Aparelho, f: Foto) {
  await a.banco.gravarFoto(f)
  await a.banco.alterar('produtos', MONSTER, (p) => ({ ...p, foto: f.id, atualizadoEm: '2027-01-15T12:00:00.000Z' }))
}

describe('fotos', () => {
  it('chegam idênticas ao outro aparelho', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    const f = foto()
    await vestir(a, f)
    await a.motor.sincronizar()
    await b.motor.sincronizar()
    expect((await b.banco.todos('produtos')).find((p) => p.id === MONSTER)!.foto).toBe(f.id)
    expect(new Uint8Array((await b.banco.lerFoto(f.id))!.bytes)).toEqual(new Uint8Array(f.bytes))
    expect(await a.banco.contarFotosPorEnviar()).toBe(0)
    // Nada mudou: outra passada não envia de novo.
    const commits = gh.commits.length
    await a.motor.sincronizar()
    await b.motor.sincronizar()
    expect(gh.commits).toHaveLength(commits)
  })

  it('offline, espera na fila sem fingir que sincronizou', async () => {
    const a = await novoAparelho()
    gh.online = false
    await vestir(a, foto())
    await a.motor.sincronizar()
    a.motor.parar()
    expect(a.estados.some((e) => e.fase === 'sincronizado')).toBe(false)
    await a.reabrir()
    expect(await a.banco.contarFotosPorEnviar()).toBe(1)
    gh.online = true
    await a.motor.sincronizar()
    expect(gh.fotos()).toHaveLength(1)
    expect(a.ultimo()?.fase).toBe('sincronizado')
  })

  it('resposta perdida no envio não duplica nem trava', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    await a.banco.gravarFoto(foto())
    gh.perderProximaResposta = true
    await a.motor.sincronizar()
    a.motor.parar()
    expect(a.ultimo()?.fase).toBe('erro')
    await a.motor.sincronizar()
    expect(a.ultimo()?.fase).toBe('sincronizado')
    expect(gh.fotos()).toHaveLength(1)
  })

  it('nunca saem para um repositório que ficou público, e o registro não se perde', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    await a.banco.gravar('registros', [registro()])
    await a.banco.gravarFoto(foto())
    gh.privado = false
    await a.motor.sincronizar()
    expect(gh.fotos()).toHaveLength(0)
    expect(a.ultimo()).toMatchObject({ fase: 'erro', codigo: 'publico' })
    expect(await a.banco.todos('registros')).toHaveLength(1)
    expect(await a.banco.contarFotosPorEnviar()).toBe(1)
  })

  it('o id da foto não consegue apontar para outro arquivo', () => {
    expect(ehProduto({ ...INICIAIS[0]!, foto: crypto.randomUUID() })).toBe(true)
    expect(ehProduto({ ...INICIAIS[0]!, foto: null })).toBe(true)
    expect(ehProduto({ ...INICIAIS[0]!, foto: '../dados/2027' })).toBe(false)
  })
})

describe('atualização do banco antigo', () => {
  async function bancoAntigo(edicao: object) {
    globalThis.indexedDB = new IDBFactory()
    const r = registro()
    const velho = await openDB('geladeira27', 1, {
      upgrade(db) {
        for (const l of ['registros', 'registros_teste', 'produtos']) db.createObjectStore(l, { keyPath: 'id' })
        db.createObjectStore('pendentes', { keyPath: 'chave' }).createIndex('loja', 'loja')
        db.createObjectStore('meta')
      },
    })
    await velho.put('registros_teste', r)
    await velho.put('meta', { dono: 'x' }, 'acesso')
    await velho.put('pendentes', { chave: `registros_teste:${r.id}`, loja: 'registros_teste', id: r.id, versao: r.atualizadoEm })
    await velho.put('produtos', INICIAIS[0]!)
    await velho.put('produtos', { ...INICIAIS[1]!, nome: 'Original', cafeinaPor100ml: null, atualizadoEm: '2026-01-01T00:00:00.000Z', ...edicao })
    velho.close()
    vi.resetModules()
    const banco = await import('../src/armazem/banco')
    return { banco, r }
  }

  it('preserva registros, fila e acesso, e corrige a Baly inicial', async () => {
    const { banco, r } = await bancoAntigo({})
    expect(await banco.todos('registros_teste')).toEqual([r])
    expect(await banco.contarPendentes(['registros_teste'])).toBe(1)
    expect(await banco.lerMeta('acesso')).toEqual({ dono: 'x' })
    expect((await banco.todos('produtos')).find((p) => p.marca === 'Baly')).toMatchObject({ nome: 'Tradicional', cafeinaPor100ml: 32 })
  })

  it('não mexe em um produto que você editou', async () => {
    const { banco } = await bancoAntigo({ nome: 'Minha Baly', atualizadoEm: '2026-12-29T00:00:00.000Z' })
    expect((await banco.todos('produtos')).find((p) => p.marca === 'Baly')!.nome).toBe('Minha Baly')
  })
})

describe('vitrine', () => {
  const todos = SABORES.flatMap((l) => l.produtos)
  it('tem ids únicos, produtos válidos e uma paleta própria para cada sabor', () => {
    expect(new Set(todos.map((p) => p.id)).size).toBe(todos.length)
    expect(todos.filter((p) => !ehProduto(p))).toEqual([])
    expect(todos.filter((p) => paletaDe(p).id !== p.paleta)).toEqual([])
    expect(todos.every((p) => p.confirmarRotulo)).toBe(true)
  })
  it('perde para qualquer edição feita em outro aparelho', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    const m = todos.find((p) => p.nome === 'Mango Loco')!
    await a.banco.gravar('produtos', [{ ...m, cafeinaPor100ml: 30, atualizadoEm: '2027-01-02T00:00:00.000Z' }])
    await a.motor.sincronizar()
    await b.banco.gravar('produtos', [m])
    await b.motor.sincronizar()
    expect((await b.banco.todos('produtos')).find((p) => p.id === m.id)!.cafeinaPor100ml).toBe(30)
  })
})

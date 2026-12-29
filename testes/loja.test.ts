import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

async function app(agora: string) {
  vi.setSystemTime(new Date(agora))
  vi.resetModules()
  globalThis.indexedDB = new IDBFactory()
  const loja = await import('../src/estado/loja')
  const banco = await import('../src/armazem/banco')
  await loja.iniciar()
  const monster = loja.useLoja.getState().produtos.find((p) => p.marca === 'Monster')!
  return { ...loja, banco, monster, s: loja.useLoja.getState }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('navigator', { onLine: true, userAgent: 'Android' })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('BroadcastChannel', undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('dez toques rápidos geram exatamente dez registros distintos', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  await Promise.all(Array.from({ length: 10 }, () => a.registrar({ produto: a.monster, recipiente: 'lata' })))
  const noDisco = await a.banco.todos('registros')
  expect(noDisco).toHaveLength(10)
  expect(new Set(noDisco.map((r) => r.id)).size).toBe(10)
  expect(a.s().registros).toHaveLength(10)
})

it('antes de 2027 é teste; no primeiro instante de 2027 em São Paulo passa a valer', async () => {
  const a = await app('2027-01-01T02:59:59.000Z')
  expect(a.s().modo).toBe('teste')
  await a.registrar({ produto: a.monster, recipiente: 'lata' })
  vi.setSystemTime(new Date('2027-01-01T03:00:00.000Z'))
  await a.registrar({ produto: a.monster, recipiente: 'lata' })
  expect(a.s().modo).toBe('real')
  expect(await a.banco.todos('registros_teste')).toHaveLength(1)
  const reais = await a.banco.todos('registros')
  expect(reais.map((r) => r.consumidoEm)).toEqual(['2027-01-01T00:00:00.000-03:00'])
  expect(a.s().registros).toHaveLength(1)
  expect(a.s().hoje).toBe('2027-01-01')
})

it('desfaz só dentro de 8 segundos, um gesto por vez', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  await a.registrar({ produto: a.monster, recipiente: 'lata' })
  await a.registrar({ produto: a.monster, recipiente: 'copo', ml: 200, quantidade: 2 })
  expect(await a.desfazer()).toBe(true)
  expect(a.s().registros.filter((r) => !r.excluidoEm)).toHaveLength(1)
  vi.setSystemTime(Date.now() + 8001)
  expect(await a.desfazer()).toBe(false)
  expect(a.s().registros.filter((r) => !r.excluidoEm)).toHaveLength(1)
})

it('mudar o catálogo não altera o passado', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  const [r] = await a.registrar({ produto: a.monster, recipiente: 'lata' })
  await a.editarProduto(a.monster.id, { cafeinaPor100ml: 10, mlPadrao: 250 })
  expect((await a.banco.todos('registros'))[0]).toEqual(r)
  expect(r).toMatchObject({ ml: 473, cafeinaMg: 154 })
})

it('recusa futuro, data fora de 2027 e troca de ano na edição', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  const base = { produto: a.monster, recipiente: 'lata' as const }
  await expect(a.registrar({ ...base, consumidoEm: new Date('2027-02-02T15:00:00Z') })).rejects.toThrow('futuro')
  await expect(a.registrar({ ...base, consumidoEm: new Date('2026-12-31T15:00:00Z') })).rejects.toThrow('2027')
  const [r] = await a.registrar(base)
  await expect(a.editar(r!.id, { consumidoEm: '2026-12-31T12:00:00.000-03:00' })).rejects.toThrow('mesmo ano')
  expect(await a.banco.todos('registros')).toHaveLength(1)
})

it('falha de gravação não aparece como registro salvo', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  const db = await a.banco.abrir()
  vi.spyOn(db, 'transaction').mockImplementation(() => {
    throw new DOMException('cheio', 'QuotaExceededError')
  })
  await expect(a.registrar({ produto: a.monster, recipiente: 'lata' })).rejects.toThrow('cheio')
  expect(a.s().registros).toHaveLength(0)
  expect(a.s().evento).toBeNull()
})

it('restaurar cria um registro novo e mantém o excluído', async () => {
  const a = await app('2027-02-01T15:00:00Z')
  const [r] = await a.registrar({ produto: a.monster, recipiente: 'lata' })
  await a.excluir(r!.id)
  await a.restaurar(r!.id)
  const t = await a.banco.todos('registros')
  expect(t).toHaveLength(2)
  expect(t.filter((x) => !x.excluidoEm)).toHaveLength(1)
})

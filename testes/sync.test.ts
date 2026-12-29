import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { proximaVersao } from '../src/nucleo/fusao'
import { GitHubFalso, novoAparelho, registro } from './apoio'

const ANO = 'dados/2027.json'
const TODAS = ['registros', 'registros_teste', 'produtos'] as const
let gh: GitHubFalso

beforeEach(() => {
  gh = new GitHubFalso()
  vi.stubGlobal('fetch', gh.fetch)
  // Sem navigator.locks: dois "aparelhos" precisam poder colidir de verdade.
  vi.stubGlobal('navigator', { onLine: true })
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T12:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('dois aparelhos', () => {
  it('juntam registros sem perder nem duplicar', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    const [ra, rb] = [registro(), registro()]
    await a.banco.gravar('registros', [ra])
    await b.banco.gravar('registros', [rb])
    await a.motor.sincronizar()
    await b.motor.sincronizar()
    await a.motor.sincronizar()
    const ids = [ra.id, rb.id].sort()
    expect(gh.itens(ANO).map((r) => r.id).sort()).toEqual(ids)
    expect((await a.banco.todos('registros')).map((r) => r.id).sort()).toEqual(ids)
    expect((await b.banco.todos('registros')).map((r) => r.id).sort()).toEqual(ids)
  })

  it('sincronizando ao mesmo tempo, os dois terminam com tudo', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    await a.banco.gravar('registros', Array.from({ length: 5 }, () => registro()))
    await b.banco.gravar('registros', Array.from({ length: 5 }, () => registro()))
    await Promise.all([a.motor.sincronizar(), b.motor.sincronizar()])
    expect(new Set(gh.itens(ANO).map((r) => r.id)).size).toBe(10)
    expect(gh.itens(ANO)).toHaveLength(10)
    expect(gh.conflitos).toBeGreaterThan(0)
  })

  it('exclusão em um não é ressuscitada pela edição offline do outro', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    const r = registro()
    await a.banco.gravar('registros', [r])
    await a.motor.sincronizar()
    await b.motor.sincronizar()
    await a.banco.alterar('registros', r.id, (x) => {
      const v = proximaVersao(x.atualizadoEm, Date.parse('2027-01-11T00:00:00Z'))
      return { ...x, excluidoEm: v, atualizadoEm: v }
    })
    await b.banco.alterar('registros', r.id, (x) => ({ ...x, nota: 'tarde', atualizadoEm: '2027-01-14T00:00:00.000Z' }))
    await a.motor.sincronizar()
    await b.motor.sincronizar()
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toHaveLength(1)
    expect(gh.itens(ANO)[0]!.excluidoEm).not.toBeNull()
    expect((await b.banco.todos('registros'))[0]!.excluidoEm).not.toBeNull()
    // A edição derrotada sai da fila: antes disso o app sincronizaria para sempre.
    expect(await b.banco.contarPendentes(TODAS)).toBe(0)
    expect(b.ultimo()?.fase).toBe('sincronizado')
  })
})

describe('conflitos e respostas perdidas', () => {
  it('em 409, relê, funde e grava de novo', async () => {
    const a = await novoAparelho()
    const b = await novoAparelho()
    const [r1, r2, r3] = [registro(), registro(), registro()]
    await a.banco.gravar('registros', [r1])
    await a.motor.sincronizar()
    await a.banco.gravar('registros', [r2])
    await b.banco.gravar('registros', [r3])
    gh.antesDoPut = () => b.motor.sincronizar()
    await a.motor.sincronizar()
    expect(gh.conflitos).toBeGreaterThan(0)
    expect(gh.itens(ANO).map((r) => r.id).sort()).toEqual([r1.id, r2.id, r3.id].sort())
    expect(a.ultimo()?.fase).toBe('sincronizado')
  })

  it('gravação aplicada com resposta perdida não duplica nem finge sucesso', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    await a.banco.gravar('registros', [registro()])
    gh.perderProximaResposta = true
    await a.motor.sincronizar()
    a.motor.parar()
    expect(a.ultimo()?.fase).toBe('erro')
    expect(await a.banco.contarPendentes(TODAS)).toBe(1)
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toHaveLength(1)
    expect(a.ultimo()?.fase).toBe('sincronizado')
  })

  it('registro feito durante o envio também chega', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    const tardio = registro()
    await a.banco.gravar('registros', [registro()])
    gh.antesDoPut = () => a.banco.gravar('registros', [tardio])
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toHaveLength(2)
    expect(await a.banco.contarPendentes(TODAS)).toBe(0)
  })
})

describe('fila offline', () => {
  it('sobrevive a fechar o app e envia exatamente um registro ao voltar', async () => {
    const a = await novoAparelho()
    gh.online = false
    const r = registro()
    await a.banco.gravar('registros', [r])
    await a.motor.sincronizar()
    a.motor.parar()
    expect(a.estados.some((e) => e.fase === 'sincronizado')).toBe(false)
    await a.reabrir()
    expect(await a.banco.todos('registros')).toEqual([r])
    gh.online = true
    await a.motor.sincronizar()
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toEqual([r])
  })

  it('agrupa registros em sequência em um único commit', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    const antes = gh.commits.length
    for (let i = 0; i < 10; i++) {
      await a.banco.gravar('registros', [registro()])
      a.motor.agendar()
    }
    await vi.waitFor(() => expect(a.ultimo()?.fase === 'sincronizado' && gh.itens(ANO).length).toBe(10))
    expect(gh.commits.length - antes).toBe(1)
  })
})

describe('token e acesso', () => {
  it('sem token, fica só no aparelho e não chama a rede', async () => {
    const espia = vi.fn(gh.fetch)
    vi.stubGlobal('fetch', espia)
    const a = await novoAparelho(false)
    await a.motor.sincronizar()
    expect(a.ultimo()).toEqual({ fase: 'local' })
    expect(espia).not.toHaveBeenCalled()
  })

  it('token expirado vira erro com ação e preserva a fila', async () => {
    const a = await novoAparelho()
    await a.motor.sincronizar()
    await a.banco.gravar('registros', [registro()])
    gh.tokenValido = false
    await a.motor.sincronizar()
    expect(a.ultimo()).toMatchObject({ fase: 'erro', codigo: 'token' })
    expect(await a.banco.contarPendentes(TODAS)).toBe(1)
    gh.tokenValido = true
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toHaveLength(1)
  })

  it('recusa repositório público e token sem escrita', async () => {
    const { GitHub } = await import('../src/sync/github')
    const api = new GitHub({ dono: 'a', repo: 'b', token: 'c' })
    await expect(api.testar()).resolves.toBeUndefined()
    gh.escrita = false
    await expect(api.testar()).rejects.toMatchObject({ codigo: 'permissao' })
    gh.privado = false
    await expect(api.testar()).rejects.toMatchObject({ codigo: 'publico' })
  })

  it('arquivo remoto corrompido nunca é sobrescrito', async () => {
    const a = await novoAparelho()
    gh.por(ANO, '{ quebrado')
    await a.banco.gravar('registros', [registro()])
    await a.motor.sincronizar()
    expect(a.ultimo()).toMatchObject({ fase: 'erro', codigo: 'formato' })
    expect(gh.arquivos.get(ANO)!.texto).toBe('{ quebrado')
    expect(await a.banco.contarPendentes(TODAS)).toBe(1)
  })
})

describe('separação de ano e teste', () => {
  it('cada ano vai para o seu arquivo e testes nunca entram em 2027', async () => {
    vi.setSystemTime(new Date('2028-01-02T12:00:00Z'))
    const a = await novoAparelho()
    const fim = registro({ consumidoEm: '2027-12-31T23:59:59.000-03:00' })
    const inicio = registro({ consumidoEm: '2028-01-01T00:00:00.000-03:00' })
    const teste = registro()
    await a.banco.gravar('registros', [fim, inicio])
    await a.banco.gravar('registros_teste', [teste])
    await a.motor.sincronizar()
    expect(gh.itens(ANO)).toEqual([fim])
    expect(gh.itens('dados/2028.json')).toEqual([inicio])
    expect(gh.itens('dados/teste.json')).toEqual([teste])
  })
})

import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classificar, limparApelido, type Participante } from '../src/nucleo/bolao'
import { registro } from './apoio'
import { BolaoLocal } from './bolaoLocal'

const URL_TESTE = 'https://bolao.exemplo.test'
const CONVITE = 'convite-de-teste'
let sv: BolaoLocal

beforeEach(() => {
  sv = new BolaoLocal(CONVITE)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-15T12:00:00Z') })
  vi.stubGlobal('fetch', sv.fetch)
  vi.stubGlobal('navigator', { onLine: true, userAgent: 'Android' })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }))
  vi.stubGlobal('location', { hash: '', origin: 'http://localhost', pathname: '/', search: '' })
  vi.stubGlobal('BroadcastChannel', undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function amigo(apelido: string, entrarJa = true) {
  vi.resetModules()
  const fabrica = new IDBFactory()
  globalThis.indexedDB = fabrica
  const banco = await import('../src/armazem/banco')
  const b = await import('../src/estado/bolao')
  await banco.abrir()
  await b.receberConvite(CONVITE)
  if (entrarJa) await b.entrar(apelido)
  return { ...b, banco, s: b.useBolao.getState }
}
const linha = (apelido: string) => sv.linhas().find((l) => l['apelido'] === apelido)

describe('bolão: envio', () => {
  it('cada amigo vê o total de todos, e só totais saem do aparelho', async () => {
    const ana = await amigo('Ana')
    await ana.banco.gravar('registros', [
      registro({ nota: 'segredo da ana', preco: 9.9 }),
      registro({ recipiente: 'copo', ml: 200 }),
      registro({ excluidoEm: '2027-01-11T00:00:00.000Z' }),
    ])
    await ana.enviarResumo()
    const bia = await amigo('Bia')
    const daAna = bia.s().placar!.participantes.find((p) => p.apelido === 'Ana')!
    expect(daAna).toMatchObject({ latas: 1, copos: 1, ml: 673, eu: false, dono: true })
    const enviados = sv.pedidos.filter((p) => p.rota === 'PUT /resumo').map((p) => Object.keys(JSON.parse(p.corpo) as object))
    expect(enviados.every((k) => k.join() === 'latas,copos,ml')).toBe(true)
    expect(JSON.stringify(sv.pedidos)).not.toContain('segredo')
    // A chave nunca é guardada em claro no servidor nem devolvida no placar.
    const vaga = (await ana.banco.lerMeta<{ chave: string }>('bolao'))!
    expect(JSON.stringify([sv.linhas(), bia.s().placar])).not.toContain(vaga.chave)
  })

  it('registros de teste e de outros anos não contam', async () => {
    const a = await amigo('Ana')
    await a.banco.gravar('registros_teste', [registro(), registro()])
    await a.banco.gravar('registros', [registro({ consumidoEm: '2028-01-01T00:00:00.000-03:00' }), registro({ consumidoEm: '2027-12-31T23:59:59.000-03:00' })])
    await a.enviarResumo()
    expect(linha('Ana')).toMatchObject({ latas: 1, copos: 0 })
  })

  it('resposta perdida não soma duas vezes', async () => {
    const a = await amigo('Ana')
    await a.banco.gravar('registros', [registro()])
    sv.perderProximaResposta = true
    await a.enviarResumo()
    expect(a.s().falha).toContain('Seus registros continuam salvos')
    await a.enviarResumo()
    await a.enviarResumo()
    expect(linha('Ana')!['latas']).toBe(1)
    expect(a.s().falha).toBe('')
  })

  it('offline não perde nada e envia o total ao voltar', async () => {
    const a = await amigo('Ana')
    sv.online = false
    for (let i = 0; i < 3; i++) {
      await a.banco.gravar('registros', [registro()])
      await a.enviarResumo()
    }
    expect(await a.banco.todos('registros')).toHaveLength(3)
    sv.online = true
    await a.enviarResumo()
    expect(linha('Ana')!['latas']).toBe(3)
  })

  it('sem novidade no mesmo dia, não gasta pedido', async () => {
    const a = await amigo('Ana')
    const antes = sv.pedidos.length
    await a.enviarResumo()
    expect(sv.pedidos).toHaveLength(antes)
    vi.setSystemTime(new Date('2027-01-16T12:00:00Z'))
    await a.enviarResumo()
    expect(sv.pedidos).toHaveLength(antes + 1)
  })

  it('fora do bolão, nada é enviado', async () => {
    const a = await amigo('Ana', false)
    await a.banco.gravar('registros', [registro()])
    await a.enviarResumo()
    expect(sv.pedidos).toHaveLength(0)
  })
})

describe('bolão: entrada e segredos', () => {
  it('resposta perdida ao entrar não cria participante repetido', async () => {
    const a = await amigo('Ana', false)
    sv.perderProximaResposta = true
    await expect(a.entrar('Ana')).rejects.toMatchObject({ codigo: 'rede' })
    await a.entrar('Ana')
    expect(sv.linhas()).toHaveLength(1)
    expect(a.s().dentro).toBe(true)
  })

  it('recusa convite errado, apelido repetido e origem estranha', async () => {
    const a = await amigo('Ana')
    const b = await amigo('x', false)
    await expect(b.entrar('  ANÁ ')).rejects.toMatchObject({ codigo: 'apelido' })
    await b.receberConvite('codigo-errado-123456')
    await expect(b.entrar('Bia')).rejects.toMatchObject({ codigo: 'convite' })
    const vaga = (await a.banco.lerMeta<{ id: string; chave: string }>('bolao'))!
    const Authorization = `Bearer ${vaga.id}.${vaga.chave}`
    expect((await sv.fetch(`${URL_TESTE}/placar`, { headers: { Authorization } })).status).toBe(200)
    expect((await sv.fetch(`${URL_TESTE}/placar`, { headers: { Authorization, Origin: 'https://outro.site' } })).status).toBe(403)
    expect((await sv.fetch(`${URL_TESTE}/placar`)).status).toBe(401)
    expect((await sv.fetch(`${URL_TESTE}/placar`, { headers: { Authorization: `Bearer ${vaga.id}.${'0'.repeat(64)}` } })).status).toBe(401)
    expect(sv.linhas()).toHaveLength(1)
  })

  it('para em 40 participantes', async () => {
    const entrar = (i: number) =>
      sv.fetch(`${URL_TESTE}/entrar`, { method: 'POST', body: JSON.stringify({ convite: CONVITE, id: crypto.randomUUID(), chave: i.toString(16).padStart(64, '0'), apelido: `Pessoa ${i}` }) })
    const r = await Promise.all(Array.from({ length: 42 }, (_, i) => entrar(i)))
    expect(r.filter((x) => x.ok)).toHaveLength(40)
    expect(sv.linhas().filter((l) => l['dono'] === 1)).toHaveLength(1)
  })

  it('palpite dos outros é segredo até o fim de janeiro em São Paulo, e depois não muda', async () => {
    const a = await amigo('Ana')
    await a.palpitar(50)
    const b = await amigo('Bia')
    const daAna = () => b.s().placar!.participantes.find((p) => p.apelido === 'Ana')!
    expect(daAna()).toMatchObject({ palpite: null, temPalpite: true })
    vi.setSystemTime(new Date('2027-02-01T02:59:59Z'))
    await b.palpitar(30)
    expect(daAna().palpite).toBeNull()
    vi.setSystemTime(new Date('2027-02-01T03:00:00Z'))
    await expect(b.palpitar(10)).rejects.toMatchObject({ codigo: 'prazo' })
    await b.enviarResumo(true)
    expect(daAna().palpite).toBe(50)
    expect(linha('Bia')!['palpite']).toBe(30)
  })

  it('só quem criou remove; removido volta à entrada sem perder registros', async () => {
    const a = await amigo('Ana')
    const b = await amigo('Bia')
    await b.banco.gravar('registros', [registro()])
    const id = (n: string) => String(linha(n)!['id'])
    await expect(b.remover(id('Ana'))).rejects.toMatchObject({ codigo: 'permissao' })
    await a.remover(id('Bia'))
    await b.enviarResumo()
    expect(b.s()).toMatchObject({ dentro: false, placar: null })
    expect(await b.banco.todos('registros')).toHaveLength(1)
    await a.sair()
    expect(sv.linhas()).toHaveLength(0)
  })

  it.each([{ latas: -1, copos: 0, ml: 0 }, { latas: 1.5, copos: 0, ml: 0 }, { latas: '9', copos: 0, ml: 0 }, [], { latas: 1 }])('recusa resumo inválido %j', async (corpo) => {
    const a = await amigo('Ana')
    const v = (await a.banco.lerMeta<{ id: string; chave: string }>('bolao'))!
    const r = await sv.fetch(`${URL_TESTE}/resumo`, { method: 'PUT', body: JSON.stringify(corpo), headers: { Authorization: `Bearer ${v.id}.${v.chave}` } })
    expect(r.status).toBe(400)
    expect(linha('Ana')!['latas']).toBe(0)
  })
})

describe('bolão: resultado', () => {
  const p = (apelido: string, total: number, palpite: number | null, enviadoEm = '2028-01-01T12:00:00Z'): Participante => ({
    id: apelido, apelido, dono: false, eu: false, palpite, temPalpite: palpite !== null, latas: total, copos: 0, ml: 0, enviadoEm,
  })
  const grupo = [p('Caio', 41, 40), p('Bia', 10, 12), p('Ana', 90, 100), p('Duda', 5, null), p('Enzo', 28, 30, '2027-12-30T12:00:00Z')]

  it('durante o ano é alfabético e sem posição', () => {
    const r = classificar({ agora: '2028-01-01T02:59:59Z', participantes: grupo })
    expect(r.acabou).toBe(false)
    expect(r.lista.map((x) => x.apelido)).toEqual(['Ana', 'Bia', 'Caio', 'Duda', 'Enzo'])
    expect(r.lista.every((x) => x.posicao === null)).toBe(true)
  })
  it('no fim ganha quem ficou mais perto sem passar, com empate dividido', () => {
    const r = classificar({ agora: '2028-01-01T03:00:00Z', participantes: grupo })
    expect(r.lista.map((x) => [x.apelido, x.posicao])).toEqual([['Bia', 1], ['Enzo', 1], ['Ana', 3], ['Caio', null], ['Duda', null]])
    expect(r.faltaEnviar).toEqual(['Enzo'])
  })
  it('apelido sem caracteres invisíveis', () => {
    expect(limparApelido(' A\u200bna  Lu ')).toBe('Ana Lu')
    expect(limparApelido('\u200b\u200b')).toBeNull()
    expect(limparApelido('--')).toBeNull()
  })
})

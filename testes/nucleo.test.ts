import { describe, expect, it } from 'vitest'
import { cafeinaPara, INICIAIS } from '../src/nucleo/catalogo'
import { fundir, iguais, proximaVersao, vencedor } from '../src/nucleo/fusao'
import { anoDe, ateMeiaNoite, deCampoLocal, diaDe, isoSaoPaulo, paraCampoLocal } from '../src/nucleo/tempo'
import { ehProduto, ehRegistro } from '../src/nucleo/validar'
import { deBase64, desserializar, ErroSync, paraBase64, serializar } from '../src/sync/github'
import { registro } from './apoio'

describe('tempo em São Paulo', () => {
  it('separa os dias exatamente à meia-noite local', () => {
    expect(diaDe(new Date('2027-03-15T02:59:59.999Z'))).toBe('2027-03-14')
    expect(diaDe(new Date('2027-03-15T03:00:00.000Z'))).toBe('2027-03-15')
  })
  it('vira o ano em São Paulo, não em UTC', () => {
    expect(anoDe(new Date('2027-01-01T02:59:59.999Z'))).toBe(2026)
    expect(anoDe(new Date('2027-01-01T03:00:00.000Z'))).toBe(2027)
    expect(anoDe(new Date('2028-01-01T02:59:59.999Z'))).toBe(2027)
    expect(anoDe(new Date('2028-01-01T03:00:00.000Z'))).toBe(2028)
  })
  it('grava ISO com fuso e preserva o instante', () => {
    const i = new Date('2027-01-01T03:00:00.123Z')
    expect(isoSaoPaulo(i)).toBe('2027-01-01T00:00:00.123-03:00')
    expect(Date.parse(isoSaoPaulo(i))).toBe(i.getTime())
  })
  it('acompanha horário de verão quando ele existiu', () => {
    expect(isoSaoPaulo(new Date('2018-12-15T12:00:00Z'))).toBe('2018-12-15T10:00:00.000-02:00')
  })
  it('converte o campo de data ida e volta', () => {
    const i = deCampoLocal('2027-02-28T23:59')!
    expect(i.toISOString()).toBe('2027-03-01T02:59:00.000Z')
    expect(paraCampoLocal(i)).toBe('2027-02-28T23:59')
    expect(deCampoLocal('ontem')).toBeNull()
  })
  it('conta o tempo até a próxima meia-noite, inclusive na virada do ano', () => {
    expect(ateMeiaNoite(new Date('2027-01-01T02:59:59.000Z'))).toBe(1000)
    expect(ateMeiaNoite(new Date('2027-01-01T03:00:00.000Z'))).toBe(86400000)
  })
})

describe('fusão', () => {
  const a = registro()
  it('une registros feitos em aparelhos diferentes', () => {
    expect(fundir([registro(), a], [registro(), a])).toHaveLength(3)
  })
  it('dá o mesmo resultado em qualquer ordem e quando repetida', () => {
    const v1 = { ...a, nota: 'um', atualizadoEm: '2027-01-11T10:00:00.000Z' }
    const v2 = { ...a, nota: 'dois', atualizadoEm: '2027-01-11T10:00:00.000Z' }
    const v3 = { ...a, excluidoEm: '2027-01-10T20:00:00.000Z', atualizadoEm: '2027-01-10T20:00:00.000Z' }
    const base = fundir([v1], [v2], [v3])
    for (const o of [[v1, v3, v2], [v2, v1, v3], [v2, v3, v1], [v3, v1, v2], [v3, v2, v1]]) {
      expect(iguais(fundir(...o.map((x) => [x])), base)).toBe(true)
    }
    expect(iguais(fundir(base, base), base)).toBe(true)
  })
  it('a edição mais recente vence', () => {
    const b = { ...a, ml: 250, atualizadoEm: '2027-06-01T00:00:00.000Z' }
    expect(vencedor(a, b).ml).toBe(250)
    expect(vencedor(b, a).ml).toBe(250)
  })
  it('exclusão vence até uma edição posterior', () => {
    const morto = { ...a, excluidoEm: '2027-01-11T00:00:00.000Z', atualizadoEm: '2027-01-11T00:00:00.000Z' }
    const editado = { ...a, nota: 'offline', atualizadoEm: '2027-02-01T00:00:00.000Z' }
    expect(vencedor(morto, editado).excluidoEm).not.toBeNull()
  })
  it('versão avança mesmo com relógio atrasado', () => {
    expect(proximaVersao('2027-05-01T00:00:00.000Z', Date.parse('2027-01-01T00:00:00Z'))).toBe('2027-05-01T00:00:00.001Z')
  })
})

describe('catálogo e formato', () => {
  it('Monster e Baly usam os valores oficiais por 200 ml', () => {
    expect(cafeinaPara(INICIAIS[0]!, 473)).toBe(154)
    expect(cafeinaPara(INICIAIS[0]!, 200)).toBe(65)
    expect(cafeinaPara(INICIAIS[1]!, 200)).toBe(64)
    expect(cafeinaPara({ cafeinaPor100ml: null }, 473)).toBeNull()
    expect(INICIAIS.every((p) => p.confirmarRotulo && ehProduto(p))).toBe(true)
  })
  it('preserva acentos ao ir e voltar do GitHub', () => {
    const r = [registro({ nota: 'açaí 🧊 "aspas"' })]
    expect(desserializar(deBase64(paraBase64(serializar('t', r))), 't', ehRegistro)).toEqual(r)
  })
  it.each([
    ['JSON quebrado', '{'],
    ['formato estranho', '[]'],
    ['tipo trocado', serializar('outro', [])],
    ['item inválido', serializar('t', [{ id: '12345678' }])],
    ['versão futura', '{"versao":2,"tipo":"t","itens":[]}'],
  ])('recusa %s', (_n, texto) => {
    expect(() => desserializar(texto, 't', ehRegistro)).toThrow(ErroSync)
  })
})

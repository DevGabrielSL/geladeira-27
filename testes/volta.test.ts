import { describe, expect, it } from 'vitest'
import { colorida, erroMedio, graus, montar } from './cilindro'

describe('volta da lata', () => {
  it('com fotos boas, o rótulo sai igual à arte', async () => {
    const { encaixe, rotulo } = await montar(colorida, [0, 90, 180, 270].map((frente) => ({ frente, distancia: 7 })))
    expect(Math.abs(encaixe.k - 1 / 7)).toBeLessThan(0.012)
    const e = erroMedio(rotulo, colorida)
    expect(e.cor).toBeLessThan(9)
    expect(e.mm).toBeLessThan(0.4)
  })

  it('acha o giro de quem não girou certinho, com a mão mexendo e a luz mudando', async () => {
    const giros = [0, 82, 185, 266]
    const { encaixe, rotulo } = await montar(colorida, [
      { frente: giros[0]!, distancia: 6, acima: 1, deLado: 0.7, ruido: 8, erro: { x: 3, y: 4 } },
      { frente: giros[1]!, distancia: 6.2, acima: 1.1, deLado: 0.7, ruido: 8, exposicao: [0.86, 0.88, 0.95], erro: { x: -4, y: -5, largura: 0.01 } },
      { frente: giros[2]!, distancia: 5.9, acima: 0.9, deLado: 0.7, ruido: 8, exposicao: [1.08, 1.05, 1], erro: { y: 3, largura: -0.01, giro: 0.01 } },
      { frente: giros[3]!, distancia: 6, acima: 1, deLado: 0.7, ruido: 8, erro: { x: 2, giro: -0.01 } },
    ])
    const e = erroMedio(rotulo, colorida)
    graus(encaixe.centros).forEach((c, i) => expect(Math.abs(c - giros[i]!)).toBeLessThan(3)) // 3 graus = 1,7 mm na lata
    expect(encaixe.confianca).toBeGreaterThan(0.4)
    expect(e.mm).toBeLessThan(1)
  })
})

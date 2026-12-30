import { describe, expect, it } from 'vitest'
import { colorida, erroMedio, graus, montar, preta } from './cilindro'

describe('volta da lata, casos difíceis', () => {
  it('percebe quando a lata foi girada para o outro lado', async () => {
    const { encaixe, rotulo } = await montar(colorida, [0, 270, 180, 90].map((frente) => ({ frente, distancia: 8 })))
    expect(encaixe.ordem).toEqual([0, 3, 2, 1])
    expect(erroMedio(rotulo, colorida).cor).toBeLessThan(9)
  })

  it('celular na mão, acima da lata e inclinado para baixo', async () => {
    const giros = [0, 86, 184, 271]
    const { encaixe, rotulo } = await montar(colorida, giros.map((frente) => ({ frente, distancia: 7.5, acima: 1.3, mira: 9, curva: 0.06, ruido: 5 })))
    const e = erroMedio(rotulo, colorida)
    // A câmera foi descoberta: distância e inclinação reais, com a moldura no valor de fábrica.
    expect(Math.abs(encaixe.k - 1 / 7.5)).toBeLessThan(0.02)
    expect(Math.abs((encaixe.mira * 180) / Math.PI - 9)).toBeLessThan(3)
    expect(encaixe.confianca).toBeGreaterThan(0.7)
    expect(e.mm).toBeLessThan(1)
  })

  it('lata quase toda preta: usa o pouco desenho que existe', async () => {
    const { encaixe, rotulo } = await montar(preta, [0, 95, 178, 272].map((frente) => ({ frente, distancia: 7, ruido: 5, deLado: 0.4 })))
    const e = erroMedio(rotulo, preta)
    expect(e.mm).toBeLessThan(1)
    ;[0, 95, 178, 272].forEach((g, i) => expect(Math.abs(graus(encaixe.centros)[i]! - g)).toBeLessThan(3)) // 3 graus = 1,7 mm na lata
  })

  it('lisa ao redor: não inventa encaixe e supõe quartos de volta', async () => {
    const { encaixe } = await montar(() => [20, 20, 20], [0, 90, 180, 270].map((frente) => ({ frente, distancia: 7, ruido: 4 })))
    graus(encaixe.centros).forEach((c, i) => expect(Math.abs(c - i * 90)).toBeLessThan(6))
    expect(encaixe.confianca).toBeLessThan(0.1)
  })
})

/** Estado do dedo compartilhado entre o gesto (DOM) e a cena, sem re-renderizar o React. */
export const gesto = {
  /** 0 = anel em repouso; 1 = prestes a estalar. */
  puxada: 0,
  /** Rotação do corpo da lata, em radianos. */
  giro: 0,
}

const ouvintes = new Set<() => void>()
export function ouvirGesto(f: () => void): () => void {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}
export const avisarGesto = () => ouvintes.forEach((f) => f())

/** O anel cede rápido no começo e endurece perto do estalo. */
export const resistencia = (x: number) => (1 - Math.exp(-1.9 * Math.max(0, x))) / (1 - Math.exp(-1.9))

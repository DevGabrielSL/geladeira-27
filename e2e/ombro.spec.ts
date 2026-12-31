import { expect, test } from '@playwright/test'

/** Rótulo inventado: ombro vermelho em cima, corpo azul embaixo. */
const rotulo = (altura: number) => {
  const t = document.createElement('canvas')
  t.width = 2048
  t.height = altura
  const c = t.getContext('2d')!
  c.fillStyle = '#1540d0'
  c.fillRect(0, 0, 2048, altura)
  c.fillStyle = '#e01818'
  c.fillRect(0, 0, 2048, altura - 1311)
  return t.toDataURL('image/jpeg', 0.9).split(',')[1]!
}

for (const [nome, altura, pintado] of [['com faixa do ombro pinta o ombro', 1423, true], ['só do corpo deixa o ombro de metal', 1311, false]] as const) {
  test(`rótulo ${nome}`, async ({ page }) => {
    await page.goto('./')
    const foto = '11111111-1111-4111-8111-111111111111'
    const produtos = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((ok) => (indexedDB.open('geladeira27').onsuccess = (e) => ok((e.target as IDBOpenDBRequest).result)))
      const r = await new Promise<{ nome: string }[]>((ok) => (db.transaction('produtos').objectStore('produtos').getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)))
      db.close()
      return r
    })
    const original = { ...produtos.find((p) => p.nome === 'Original')!, foto, atualizadoEm: new Date().toISOString() }
    const copia = { app: 'geladeira-27', versao: 2, registros: [], registrosTeste: [], produtos: [original], fotos: [{ id: foto, jpeg: await page.evaluate(rotulo, altura) }] }
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.getByLabel('Restaurar cópia').setInputFiles({ name: 'latas.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copia)) })
    await expect(page.getByText('0 registros novos e 1 lata')).toBeVisible()
    await page.getByRole('button', { name: 'Fechar' }).click()

    const lata = page.getByRole('button', { name: 'Monster Original' }).locator('img')
    await expect(lata).toHaveAttribute('data-foto', 'true')
    // Conta, no meio da lata, as linhas vermelhas (ombro) e azuis (corpo).
    const cores = await lata.evaluate(async (img: HTMLImageElement) => {
      await img.decode()
      const t = document.createElement('canvas')
      t.width = img.naturalWidth
      t.height = img.naturalHeight
      const c = t.getContext('2d')!
      c.drawImage(img, 0, 0)
      const d = c.getImageData(Math.floor(t.width / 2), 0, 1, t.height).data
      let [vermelhas, azuis, invadiu] = [0, 0, false]
      for (let y = 0; y < t.height; y++) {
        const [r, , b] = [d[y * 4]!, 0, d[y * 4 + 2]!]
        if (r > b + 60) {
          vermelhas++
          if (azuis > 2) invadiu = true
        } else if (b > r + 60) azuis++
      }
      return { vermelhas, azuis, invadiu }
    })
    expect(cores.azuis).toBeGreaterThan(80)
    expect(cores.invadiu).toBe(false)
    if (pintado) expect(cores.vermelhas).toBeGreaterThan(5)
    else expect(cores.vermelhas).toBe(0)
  })
}

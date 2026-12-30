import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { fotografar, type Arte, type Clique } from '../testes/cilindro'

const [L, A] = [1536, 944]

/** Rótulo inventado, com letras e quadros por toda a volta. Nenhuma arte de marca entra no repositório. */
const desenharArte = ([L, A]: number[]) => {
  const t = document.createElement('canvas')
  t.width = L!
  t.height = A!
  const c = t.getContext('2d')!
  c.fillStyle = '#131417'
  c.fillRect(0, 0, L!, A!)
  const centro = (g: number) => ((g / 360) * L!) % L!
  const escrever = (texto: string, g: number, y: number, tam: number, cor: string) => {
    c.font = `900 ${tam}px sans-serif`
    c.textAlign = 'center'
    c.fillStyle = cor
    for (const x of [centro(g), centro(g) + L!]) c.fillText(texto, x, y)
  }
  for (const x of [0, L!]) {
    c.fillStyle = '#ff7a1a'
    c.beginPath()
    c.arc(x, 330, 130, 0, 7)
    c.fill()
    c.fillStyle = '#131417'
    c.fillRect(x - 90, 312, 180, 36)
  }
  escrever('LATA', 0, 600, 110, '#f2f2f2')
  escrever('fictícia', 0, 670, 54, '#ff7a1a')
  escrever('473 ml', 0, 880, 40, '#f2f2f2')
  escrever('EMENDA', 45, 200, 44, '#8fd8ff')
  escrever('GELADA', 135, 760, 48, '#ff7a1a')
  escrever('LATERAL', 225, 420, 48, '#8fd8ff')
  escrever('ENCONTRO', 315, 780, 42, '#f2f2f2')
  // Tabela na direita e código de barras na esquerda, como em qualquer lata.
  c.fillStyle = '#f2f2f2'
  c.fillRect(centro(90) - 110, 300, 220, 380)
  c.fillStyle = '#131417'
  c.font = '600 22px sans-serif'
  c.textAlign = 'left'
  for (let i = 0; i < 11; i++) {
    c.fillText(`Item ${i + 1}`, centro(90) - 98, 334 + i * 32)
    c.fillText(`${(i * 37) % 90} g`, centro(90) + 40, 334 + i * 32)
    c.fillRect(centro(90) - 100, 341 + i * 32, 200, 2)
  }
  escrever('ATRÁS', 180, 300, 90, '#ff7a1a')
  for (let i = 0; i < 9; i++) escrever(`linha miúda de texto ${i + 1}`, 180, 380 + i * 34, 24, '#c9ccd0')
  c.fillStyle = '#f2f2f2'
  c.fillRect(centro(270) - 100, 480, 200, 150)
  c.fillStyle = '#131417'
  for (let x = -84, i = 0; x < 84; i++) {
    const w = 2 + ((i * 7) % 5)
    c.fillRect(centro(270) + x, 494, w, 122)
    x += w + 2 + ((i * 3) % 4)
  }
  return btoa(Array.from(c.getImageData(0, 0, L!, A!).data, (b) => String.fromCharCode(b)).join(''))
}

async function arteDe(page: Page): Promise<Arte> {
  const d = Buffer.from(await page.evaluate(desenharArte, [L, A]), 'base64')
  return (u, v) => {
    const i = (Math.min(A - 1, Math.floor(v * A)) * L + Math.min(L - 1, Math.floor(u * L))) * 4
    return [d[i]!, d[i + 1]!, d[i + 2]!]
  }
}

async function png(page: Page, arte: Arte, c: Clique): Promise<Buffer> {
  const v = fotografar(arte, c)
  const b64 = await page.evaluate(
    ({ dados, l, a }) => {
      const t = document.createElement('canvas')
      t.width = l
      t.height = a
      const bytes = Uint8ClampedArray.from(atob(dados), (x) => x.charCodeAt(0))
      t.getContext('2d')!.putImageData(new ImageData(bytes, l, a), 0, 0)
      return t.toDataURL('image/jpeg', 0.95).split(',')[1]!
    },
    { dados: Buffer.from(v.dados.buffer).toString('base64'), l: v.largura, a: v.altura },
  )
  return Buffer.from(b64, 'base64')
}

/**
 * Diferença média de cor entre a lata guardada no aparelho e a arte original.
 * Tolera 1 mm para os lados e 2 mm na altura, que depende da moldura e de quem apara.
 */
async function diferenca(page: Page, arte: Arte): Promise<{ media: number; largura: number }> {
  const r = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => (indexedDB.open('geladeira27').onsuccess = (e) => ok((e.target as IDBOpenDBRequest).result)))
    const fotos = await new Promise<{ bytes: ArrayBuffer }[]>((ok) => (db.transaction('fotos').objectStore('fotos').getAll().onsuccess = (e) => ok((e.target as IDBRequest).result)))
    db.close()
    const b = await createImageBitmap(new Blob([fotos[0]!.bytes]))
    const t = document.createElement('canvas')
    t.width = 512
    t.height = 315
    const c = t.getContext('2d')!
    c.imageSmoothingQuality = 'high'
    c.drawImage(b, 0, 0, 512, 315)
    return { largura: b.width, quantas: fotos.length, dados: [...c.getImageData(0, 0, 512, 315).data] }
  })
  expect(r.quantas).toBe(1)
  let [soma, n] = [0, 0]
  for (let y = 12; y < 303; y += 2) {
    for (let x = 0; x < 512; x += 2) {
      const i = (y * 512 + x) * 4
      let melhor = Infinity
      for (const dx of [-2, -1, 0, 1, 2]) {
        for (let dy = -5; dy <= 5; dy++) {
          const u = (x + 0.5 + dx) / 512 + 0.5
          const soma4 = [0, 0, 0]
          for (const s of [-0.3, 0.3]) for (const q of [-0.3, 0.3]) arte((u + s / 512) % 1, Math.min(0.999, (y + 0.5 + dy + q) / 315)).forEach((k, j) => (soma4[j]! += k / 4))
          melhor = Math.min(melhor, soma4.reduce((s, k, j) => s + Math.abs(k - r.dados[i + j]!), 0) / 3)
        }
      }
      soma += melhor
      n++
    }
  }
  return { media: soma / n, largura: r.largura }
}

test('quatro fotos viram a lata inteira, sem internet, e a cópia recupera tudo em outro celular', async ({ context, page, browser }, info) => {
  test.setTimeout(90000)
  await page.goto('./')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await page.reload()
  const arte = await arteDe(page)
  // Giros tortos, câmera um pouco acima e luz de lado, como na vida real.
  const cliques: Clique[] = [0, 84, 183, 268].map((frente, i) => ({ frente, distancia: 7, acima: 1.1, mira: 6, deLado: 0.4, ruido: 5, exposicao: i === 1 ? [0.88, 0.9, 0.94] : [1, 1, 1] }))
  const fotos: Buffer[] = []
  for (const c of cliques) fotos.push(await png(page, arte, c))
  await context.setOffline(true)

  await page.getByRole('button', { name: 'Pôr a lata real' }).click()
  await page.getByRole('button', { name: 'Lata inteira, com 4 fotos' }).click()
  const volta = page.getByRole('dialog', { name: 'Lata inteira' })
  for (let i = 0; i < 4; i++) {
    if (i === 2) {
      await expect(volta.getByRole('heading', { name: 'Foto 3 de 4' })).toBeVisible()
      // O Android fechou o app durante a câmera: as duas primeiras continuam lá.
      await page.reload()
      await page.getByRole('button', { name: 'Pôr a lata real' }).click()
      await page.getByRole('button', { name: 'Lata inteira, com 4 fotos' }).click()
    }
    await expect(volta.getByRole('heading', { name: `Foto ${i + 1} de 4` })).toBeVisible()
    await volta.getByLabel('Fotografar').setInputFiles({ name: 'lata.jpg', mimeType: 'image/jpeg', buffer: fotos[i]! })
    const encaixe = page.getByRole('dialog', { name: `Encaixar a foto ${i + 1}` })
    if (i === 1) await page.waitForTimeout(400)
    if (i === 1) await page.screenshot({ path: 'capturas/volta-encaixe.png' })
    await encaixe.getByRole('button', { name: 'Encaixou' }).click()
  }
  const t0 = Date.now()
  await expect(volta.getByRole('button', { name: 'Usar esta lata' })).toBeVisible({ timeout: 40000 })
  info.annotations.push({ type: 'tempo de montagem', description: `${Date.now() - t0} ms` })
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'capturas/volta-pronta.png' })
  // De perto, cada junção: é onde um degrau apareceria.
  for (const giro of [0.125, 0.375, -0.375, -0.125]) {
    await volta.getByLabel('Girar para conferir').fill(String(giro))
    await page.waitForTimeout(150)
    await volta.getByLabel(/^Lata pronta/).screenshot({ path: `capturas/volta-juncao${giro}.png` })
  }
  // A moldura automática deixou um fio de metal na base.
  await volta.getByLabel('Aparar embaixo').fill('0.0175')
  await volta.getByLabel('Girar para conferir').fill('0')
  await page.waitForTimeout(200)
  await page.locator('.gaveta-conteudo').last().evaluate((e) => e.scrollTo(0, 9999))
  await page.screenshot({ path: 'capturas/volta-aparar.png' })
  await volta.getByRole('button', { name: 'Usar esta lata' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const lata = page.getByRole('button', { name: 'Monster Original' }).locator('img')
  await expect(lata).toHaveAttribute('data-foto', 'true')
  const d = await diferenca(page, arte)
  console.log('lata inteira:', d, info.annotations.at(-1)?.description)
  expect(d.largura).toBe(2048)
  expect(d.media).toBeLessThan(6)

  await page.getByRole('button', { name: 'Registrar lata' }).click()
  await expect(page.locator('.contador')).toHaveText('1')
  await page.waitForTimeout(2600)
  await page.screenshot({ path: 'capturas/volta-inicio.png' })

  // Cópia em arquivo: sai deste aparelho e entra em outro, duas vezes, sem duplicar.
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const baixado = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Fazer cópia' }).click()
  const buffer = readFileSync((await (await baixado).path())!)
  expect(buffer.includes('github_pat')).toBe(false)
  const outro = await browser.newContext()
  const q = await outro.newPage()
  await q.goto('./')
  await expect(q.locator('.contador')).toHaveText('0')
  await q.getByRole('button', { name: 'Ajustes' }).click()
  const abrir = (b: Buffer) => q.getByLabel('Restaurar cópia').setInputFiles({ name: 'copia.json', mimeType: 'application/json', buffer: b })
  await abrir(Buffer.from('{"registros":"x"}'))
  await expect(q.getByText('Este arquivo não é uma cópia da Geladeira 27.')).toBeVisible()
  await abrir(buffer)
  await expect(q.getByText('1 registro novo e 1 lata')).toBeVisible()
  await abrir(buffer)
  await expect(q.getByText('0 registros novos e 0 latas')).toBeVisible()
  await q.getByRole('button', { name: 'Fechar' }).click()
  await expect(q.locator('.contador')).toHaveText('1')
  await expect(q.getByRole('button', { name: 'Monster Original' }).locator('img')).toHaveAttribute('data-foto', 'true')
  await outro.close()
})

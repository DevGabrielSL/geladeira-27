import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { expect, test } from '@playwright/test'

const TIPOS: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }

/** Publica o mesmo app duas vezes: a segunda versão tem outro cache e uma marca no HTML. */
let versao = 1
let servidor: Server
let endereco = ''

test.beforeEach(async () => {
  versao = 1
  servidor = createServer((q, r) => {
    const caminho = new URL(q.url!, 'http://x').pathname.replace(/^\/geladeira-27\//, '') || 'index.html'
    const arquivo = join('dist', caminho)
    if (!existsSync(arquivo)) return void r.writeHead(404).end()
    let corpo: Buffer | string = readFileSync(arquivo)
    if (caminho === 'sw.js') corpo = corpo.toString().replace('geladeira27-', `geladeira27-v${versao}-`)
    if (caminho === 'index.html') corpo = corpo.toString().replace('<head>', `<head><meta name="versao" content="${versao}">`)
    r.writeHead(200, { 'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream' }).end(corpo)
  })
  await new Promise<void>((ok) => servidor.listen(0, ok))
  endereco = `http://localhost:${(servidor.address() as AddressInfo).port}/geladeira-27/`
})
test.afterEach(() => void servidor.close())

test('avisa da versão nova, espera o desfazer e troca sem perder o registro', async ({ page }) => {
  const marca = () => page.locator('meta[name="versao"]').getAttribute('content')
  const atualizar = page.getByRole('button', { name: 'Atualizar' })
  await page.goto(endereco)
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await page.waitForTimeout(600)
  // Primeira instalação: nada a atualizar.
  await expect(atualizar).toHaveCount(0)

  versao = 2
  await page.reload()
  await expect(atualizar).toBeVisible({ timeout: 15000 })
  expect(await marca()).toBe('1')
  await page.screenshot({ path: 'capturas/atualizar.png' })

  await page.getByRole('button', { name: 'Registrar lata' }).click()
  await expect(page.locator('.contador')).toHaveText('1')
  await expect(atualizar).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible()
  await expect(atualizar).toBeVisible({ timeout: 12000 })

  await atualizar.click()
  await expect.poll(marca, { timeout: 10000 }).toBe('2')
  await expect(page.locator('.contador')).toHaveText('1')
  await page.waitForTimeout(800)
  await expect(atualizar).toHaveCount(0)
})

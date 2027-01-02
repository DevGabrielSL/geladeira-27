import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { desenharFicticia } from '../scripts/lata-ficticia.mjs'
import { GitHubFalso } from '../testes/githubFalso'

/** O app publicado de verdade (build + service worker), com o GitHub simulado. */
async function rede(contexto: BrowserContext, gh: GitHubFalso): Promise<void> {
  await contexto.route('https://api.github.com/**', async (rota) => {
    const q = rota.request()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (q.method() === 'OPTIONS') return rota.fulfill({ status: 204, headers: cors })
    try {
      const r = await gh.fetch(q.url(), { method: q.method(), body: q.postData() })
      await rota.fulfill({ status: r.status, headers: cors, body: await r.text() })
    } catch {
      await rota.abort('internetdisconnected')
    }
  })
}

async function conectar(p: Page): Promise<void> {
  await p.getByRole('button', { name: 'Ajustes' }).click()
  await p.getByLabel('Conta do GitHub').fill('conta-de-teste')
  await p.getByLabel('Token', { exact: true }).fill('github_pat_teste')
  await p.getByLabel('Expira em').fill('2027-12-01')
  await p.getByRole('button', { name: 'Testar e conectar' }).click()
  await expect(p.getByText('Conectado. Leitura e escrita confirmadas.')).toBeVisible()
  await p.getByRole('button', { name: 'Fechar' }).click()
  await expect(p.getByText(/Sincronizado às/)).toBeVisible()
}

/** Data fixa: o arquivo de destino depende do ano, e o teste não pode mudar com o calendário. */
const EM_2027 = new Date('2027-01-05T15:00:00Z')
const total = (p: Page) => p.locator('.contador')
const registrarLata = (p: Page) => p.getByRole('button', { name: 'Registrar lata' })
const comSW = (p: Page) => p.evaluate(async () => void (await navigator.serviceWorker.ready))

for (const caso of [
  { nome: 'antes de 2027 vai para o arquivo de teste', agora: '2026-12-31T15:00:00Z', arquivo: 'dados/teste.json', outro: 'dados/2027.json' },
  { nome: 'em 2027 vai para o arquivo do ano', agora: '2027-01-05T15:00:00Z', arquivo: 'dados/2027.json', outro: 'dados/teste.json' },
]) {
  test(`offline, fechar, reabrir, reconectar: exatamente um registro (${caso.nome})`, async ({ context }) => {
    const gh = new GitHubFalso()
    await rede(context, gh)
    await context.clock.setFixedTime(new Date(caso.agora))
    let p = await context.newPage()
    await p.goto('./')
    await conectar(p)
    await comSW(p)
    await p.reload() // a partir daqui o service worker atende a página

    gh.online = false
    await context.setOffline(true)
    await registrarLata(p).click()
    await expect(total(p)).toHaveText('1')
    await expect(p.getByText('Sem internet. Salvo no aparelho')).toBeVisible()
    await p.close()

    p = await context.newPage()
    await p.goto('./') // ainda offline: quem abre é o cache
    await expect(total(p)).toHaveText('1')
    await expect(p.getByText(/Sincronizado às/)).toHaveCount(0)
    expect(gh.itens(caso.arquivo)).toHaveLength(0)

    gh.online = true
    await context.setOffline(false)
    await expect(p.getByText(/Sincronizado às/)).toBeVisible()
    await p.reload()
    await expect(p.getByText(/Sincronizado às/)).toBeVisible()
    await expect(total(p)).toHaveText('1')
    expect(gh.itens(caso.arquivo)).toHaveLength(1)
    expect(gh.itens(caso.outro)).toHaveLength(0)
  })
}

test('dez toques rápidos: dez registros distintos, um commit', async ({ context, page }) => {
  const gh = new GitHubFalso()
  await rede(context, gh)
  await context.clock.setFixedTime(EM_2027)
  await page.goto('./')
  await conectar(page)
  const antes = gh.commits.length
  await registrarLata(page).evaluate((b: HTMLButtonElement) => {
    for (let i = 0; i < 10; i++) b.click()
  })
  await expect(total(page)).toHaveText('10')
  await expect.poll(() => gh.itens('dados/2027.json').length, { timeout: 15000 }).toBe(10)
  expect(new Set(gh.itens('dados/2027.json').map((r) => r.id)).size).toBe(10)
  expect(gh.commits.length - antes).toBe(1)
})

test('puxar o anel até o fim registra uma vez; soltar antes não registra', async ({ page }) => {
  await page.goto('./')
  const caixa = (await page.locator('.alcance').boundingBox())!
  const [x, y] = [caixa.x + caixa.width / 2, caixa.y + caixa.height * 0.35]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y - 70, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expect(total(page)).toHaveText('0')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y - 240, { steps: 20 })
  await page.mouse.up()
  await expect(total(page)).toHaveText('1')
  // Girar a lata é outro eixo e não registra.
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y - 10, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expect(total(page)).toHaveText('1')
})

test('desfazer remove o último e o histórico restaura', async ({ page }) => {
  await page.goto('./')
  await registrarLata(page).click()
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(total(page)).toHaveText('0')
  await page.getByRole('button', { name: 'Histórico' }).click()
  await page.getByText('Excluídos').click()
  await page.getByRole('button', { name: 'Restaurar' }).click()
  await page.getByRole('button', { name: 'Fechar' }).click()
  await expect(total(page)).toHaveText('1')
})

test('atalho do ícone registra uma vez, mesmo recarregando', async ({ page }) => {
  await page.goto('./?registrar=2')
  await expect(total(page)).toHaveText('1')
  await expect(page.getByText('Baly Tradicional na geladeira')).toBeVisible()
  await page.reload()
  await expect(total(page)).toHaveText('1')
})

test('copo com detalhes e novo produto sem cafeína', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Catálogo' }).click()
  await page.getByRole('button', { name: 'Novo produto' }).click()
  await page.getByLabel('Marca').fill('Baly')
  await page.getByLabel('Sabor').fill('Sabor de teste')
  await page.getByRole('button', { name: 'Salvar produto' }).click()
  await expect(page.getByRole('dialog', { name: 'Novo produto' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Fechar' }).click()
  await expect(page.getByRole('heading', { name: 'Baly Sabor de teste' })).toBeVisible()
  await page.getByRole('button', { name: 'Copo', exact: true }).click()
  await page.getByText('200 ml', { exact: true }).click()
  await page.getByRole('button', { name: 'Aumentar' }).click()
  await page.getByRole('button', { name: 'Registrar 2 copos' }).click()
  await expect(total(page)).toHaveText('2')
  await page.getByRole('button', { name: 'Histórico' }).click()
  await expect(page.getByText(/copo de 200 ml$/)).toHaveCount(2)
})

test('token recusado avisa e mantém o registro na fila', async ({ context, page }) => {
  const gh = new GitHubFalso()
  await rede(context, gh)
  await context.clock.setFixedTime(EM_2027)
  await page.goto('./')
  await conectar(page)
  gh.tokenValido = false
  await registrarLata(page).click()
  await expect(page.getByText('Token recusado. Trocar')).toBeVisible()
  await expect(total(page)).toHaveText('1')
  gh.tokenValido = true
  await page.reload()
  await expect.poll(() => gh.itens('dados/2027.json').length).toBe(1)
})

test('sem WebGL, a versão 2D registra pelo gesto', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...r: unknown[]) {
      return tipo.startsWith('webgl') ? null : (original as (...a: unknown[]) => unknown).call(this, tipo, ...r)
    } as typeof original
  })
  await page.goto('./')
  await expect(page.locator('.lata2d-tela')).toBeVisible()
  await expect(page.locator('.cena3d')).toHaveCount(0)
  const c = (await page.locator('.alcance').boundingBox())!
  await page.mouse.move(c.x + c.width / 2, c.y + 90)
  await page.mouse.down()
  await page.mouse.move(c.x + c.width / 2, c.y - 120, { steps: 12 })
  await page.mouse.up()
  await expect(total(page)).toHaveText('1')
})

test('CSP sem violações, sem terceiros e sem tocar no cache de outros apps', async ({ page }) => {
  const erros: string[] = []
  const fora: string[] = []
  page.on('request', (r) => !/^(http:\/\/localhost:4173\/geladeira-27\/|data:|blob:)/.test(r.url()) && fora.push(r.url()))
  await page.goto('./manifest.webmanifest')
  await page.evaluate(async () => void (await (await caches.open('outro-app-v1')).put('/outro-app/x', new Response('meu'))))
  // O /favicon.ico é do manifesto aberto acima, não do app: o Chrome às vezes o pede com atraso.
  page.on('console', (m) => m.type() === 'error' && new URL(m.location().url || page.url()).pathname !== '/favicon.ico' && erros.push(`${m.text()} ${m.location().url}`))
  page.on('pageerror', (e) => erros.push(e.message))
  await page.goto('./')
  await comSW(page)
  await expect(page.locator('.cena3d')).toHaveAttribute('data-pronta', 'true', { timeout: 15000 })
  await registrarLata(page).click()
  await page.waitForTimeout(2500)
  const { caixas, escopo, chaves, bancos } = await page.evaluate(async () => ({
    caixas: await caches.keys(),
    escopo: (await navigator.serviceWorker.ready).scope,
    chaves: Object.keys(localStorage),
    bancos: (await indexedDB.databases()).map((d) => d.name),
  }))
  expect(erros).toEqual([])
  expect(fora).toEqual([])
  expect(caixas).toContain('outro-app-v1')
  expect(caixas.filter((c) => c !== 'outro-app-v1').every((c) => c.startsWith('geladeira27-'))).toBe(true)
  expect(escopo.endsWith('/geladeira-27/')).toBe(true)
  expect(chaves.every((c) => c.startsWith('geladeira27'))).toBe(true)
  expect(bancos).toEqual(['geladeira27'])
})

test('foto offline veste a lata, sobrevive a reabrir e chega a outro aparelho', async ({ context, browser }) => {
  const gh = new GitHubFalso()
  await rede(context, gh)
  await context.clock.setFixedTime(EM_2027)
  let p = await context.newPage()
  await p.goto('./')
  await conectar(p)
  await comSW(p)
  await p.reload()
  const lata = (q: Page) => q.getByRole('button', { name: 'Monster Original' }).locator('img')
  await expect(lata(p)).toHaveAttribute('src', /png/)
  const desenho = await lata(p).getAttribute('src')
  const buffer = Buffer.from(await p.evaluate(desenharFicticia), 'base64')

  gh.online = false
  await context.setOffline(true)
  await p.getByRole('button', { name: 'Catálogo' }).click()
  await p.getByRole('button', { name: 'Editar Monster Original' }).click()
  await p.getByLabel('Escolher imagem').setInputFiles({ name: 'lata.png', mimeType: 'image/png', buffer })
  const area = p.getByLabel(/^Foto com a moldura/)
  const centro = () =>
    area.evaluate((t: HTMLCanvasElement) => [...t.getContext('2d')!.getImageData(t.width / 2, t.height * 0.36, 1, 1).data].slice(0, 3))
  await expect.poll(async () => Math.min(...(await centro()))).toBeGreaterThan(240) // o círculo branco da lata fictícia
  const previa = () => p.getByLabel('Prévia da lata vestida com a foto').evaluate((t: HTMLCanvasElement) => t.toDataURL())
  const antes = await previa()
  const c = (await area.boundingBox())!
  await p.mouse.move(c.x + c.width / 2, c.y + 150)
  await p.mouse.down()
  await p.mouse.move(c.x + c.width / 2 + 12, c.y + 150, { steps: 4 })
  await p.mouse.up()
  await expect.poll(previa).not.toBe(antes)
  await p.getByRole('button', { name: 'Usar esta foto' }).click()
  await p.getByRole('button', { name: 'Salvar produto' }).click()
  await expect(p.getByRole('dialog', { name: 'Editar produto' })).toHaveCount(0)
  await p.getByRole('button', { name: 'Fechar' }).click()
  await expect(lata(p)).not.toHaveAttribute('src', desenho!)
  await expect(lata(p)).toHaveAttribute('data-foto', 'true')
  await p.close()

  p = await context.newPage()
  await p.goto('./')
  await expect.poll(async () => (await lata(p).getAttribute('src'))?.includes('png') && (await lata(p).getAttribute('data-foto')) === 'true').toBe(true)
  await registrarLata(p).click()
  await expect(total(p)).toHaveText('1')
  expect(gh.fotos()).toHaveLength(0)

  gh.online = true
  await context.setOffline(false)
  await expect.poll(() => gh.fotos().length, { timeout: 15000 }).toBe(1)
  await expect(p.getByText(/Sincronizado às/)).toBeVisible()
  const [caminho, jpeg] = gh.fotos()[0]!
  expect(caminho).toMatch(/^fotos\/[0-9a-f-]{36}\.jpg$/)
  expect(jpeg.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  expect(jpeg.length).toBeLessThan(600_000)
  expect(jpeg.includes('Exif')).toBe(false)
  expect(gh.itens('dados/2027.json')).toHaveLength(1)

  const outro = await browser.newContext()
  await rede(outro, gh)
  const q = await outro.newPage()
  await q.goto('./')
  await conectar(q)
  await expect.poll(async () => (await lata(q).getAttribute('data-foto')) === 'true' && (await lata(q).getAttribute('src'))?.includes('png')).toBe(true)
  await outro.close()
})

test('botão da tela inicial veste a lata em foco e some', async ({ page }) => {
  await page.goto('./')
  const botao = page.getByRole('button', { name: 'Pôr a lata real' })
  await botao.click()
  const buffer = Buffer.from(await page.evaluate(desenharFicticia), 'base64')
  await page.getByLabel('Fotografar a lata').setInputFiles({ name: 'lata.png', mimeType: 'image/png', buffer })
  await page.getByRole('button', { name: 'Usar esta foto' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(botao).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Monster Original' }).locator('img')).toHaveAttribute('data-foto', 'true')
  // Outro sabor continua sem foto, com o botão à mão.
  await page.getByRole('button', { name: 'Baly Tradicional' }).click()
  await expect(botao).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Monster Original' }).locator('img')).toHaveAttribute('data-foto', 'true')
})

test('vitrine põe um sabor na geladeira, foca nele e tira sem perder registros', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Catálogo' }).click()
  await page.getByRole('button', { name: 'Sabores do Brasil' }).click()
  const vitrine = page.getByRole('dialog', { name: 'Sabores do Brasil' })
  await vitrine.getByText('Mango Loco').click()
  await expect(vitrine.getByText('Monster Mango Loco entrou na geladeira.')).toBeVisible()
  await vitrine.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Fechar' }).click()
  await expect(page.getByRole('heading', { name: 'Monster Mango Loco' })).toBeVisible()
  await registrarLata(page).click()
  await expect(total(page)).toHaveText('1')
  await page.getByRole('button', { name: 'Catálogo' }).click()
  await page.getByRole('button', { name: 'Sabores do Brasil' }).click()
  await vitrine.getByText('Mango Loco').click()
  await vitrine.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Fechar' }).click()
  await expect(page.getByRole('button', { name: 'Monster Mango Loco' })).toHaveCount(0)
  await expect(total(page)).toHaveText('1')
})

test('alvos de toque têm pelo menos 48 px', async ({ page }) => {
  await page.goto('./')
  await registrarLata(page).click()
  const pequenos = await page.locator('button:visible').evaluateAll((bs) =>
    bs.map((b) => ({ t: b.getAttribute('aria-label') ?? b.textContent, r: b.getBoundingClientRect() })).filter((b) => b.r.width < 48 || b.r.height < 48).map((b) => `${b.t} ${b.r.width}x${b.r.height}`),
  )
  expect(pequenos).toEqual([])
})

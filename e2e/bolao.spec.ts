import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { BolaoLocal } from '../testes/bolaoLocal'

const CONVITE = 'convite-de-teste-e2e'

/** Navegador separado para cada amigo, todos falando com o mesmo servidor. */
async function aparelho(browser: Browser, sv: BolaoLocal): Promise<[BrowserContext, Page]> {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'pt-BR', timezoneId: 'Asia/Tokyo' })
  await c.clock.setFixedTime(new Date('2027-01-05T15:00:00Z'))
  await c.route('https://bolao.exemplo.test/**', async (rota) => {
    const q = rota.request()
    try {
      const r = await sv.fetch(q.url(), { method: q.method(), headers: { ...(await q.allHeaders()), origin: BolaoLocal.ORIGEM }, ...(q.postData() ? { body: q.postData()! } : {}) })
      await rota.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() })
    } catch {
      await rota.abort('internetdisconnected')
    }
  })
  return [c, await c.newPage()]
}

async function entrar(p: Page, apelido: string, palpite: string): Promise<void> {
  await p.goto(`./#convite=${CONVITE}`)
  const tela = p.getByRole('dialog', { name: 'Bolão dos amigos' })
  await tela.getByLabel('Seu apelido no placar').fill(apelido)
  await tela.getByRole('button', { name: 'Entrar no bolão' }).click()
  await tela.getByLabel('Meu palpite para 2027').fill(palpite)
  await tela.getByRole('button', { name: 'Guardar palpite' }).click()
  await expect(tela.getByText('Palpite guardado.', { exact: true })).toBeVisible()
  await tela.getByRole('button', { name: 'Fechar' }).click()
}

test('dois amigos entram pelo link, registram e se veem no placar', async ({ browser }) => {
  const sv = new BolaoLocal(CONVITE)
  const [ca, ana] = await aparelho(browser, sv)
  const [cb, bia] = await aparelho(browser, sv)
  const erros: string[] = []
  for (const p of [ana, bia]) p.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load/.test(m.text()) && erros.push(m.text()))
  await entrar(ana, 'Ana', '40')
  await entrar(bia, 'Bia', '25')
  // O código não fica no endereço nem chega ao servidor do site.
  expect(ana.url()).not.toContain('convite')

  await ana.getByRole('button', { name: 'Registrar lata' }).click()
  await ana.getByRole('button', { name: 'Registrar lata' }).click()
  await expect.poll(() => sv.linhas().find((l) => l['apelido'] === 'Ana')!['latas']).toBe(2)

  // Bia registra sem servidor: o registro vale na hora e o placar recebe depois.
  sv.online = false
  await bia.getByRole('button', { name: 'Registrar lata' }).click()
  await expect(bia.locator('.contador')).toHaveText('1')
  await bia.waitForTimeout(1800)
  expect(sv.linhas().find((l) => l['apelido'] === 'Bia')!['latas']).toBe(0)
  sv.online = true
  await bia.reload()
  await expect.poll(() => sv.linhas().find((l) => l['apelido'] === 'Bia')!['latas']).toBe(1)

  await bia.getByRole('button', { name: 'Amigos' }).click()
  const daAna = bia.locator('.regua', { hasText: 'Ana' })
  await expect(daAna.locator('strong')).toHaveText('2')
  await expect(daAna.getByText('Palpite guardado')).toBeVisible()
  await expect(bia.getByRole('dialog')).not.toContainText('40')
  await expect(daAna.getByRole('button')).toHaveCount(0) // só quem criou remove

  // Desfazer também corrige o placar.
  await ana.getByRole('button', { name: 'Desfazer' }).click()
  await expect.poll(() => sv.linhas().find((l) => l['apelido'] === 'Ana')!['latas']).toBe(1)

  // Quem criou remove alguém em dois passos. Bia perde a vaga, não os registros.
  await ana.getByRole('button', { name: 'Amigos' }).click()
  await ana.getByRole('button', { name: 'Remover alguém' }).click()
  await ana.getByRole('button', { name: 'Remover Bia', exact: true }).click()
  expect(sv.linhas()).toHaveLength(2)
  await ana.getByRole('button', { name: 'Remover Bia mesmo' }).click()
  await expect(ana.locator('.regua')).toHaveCount(1)
  await bia.reload()
  await expect(bia.locator('.contador')).toHaveText('1')
  await bia.getByRole('button', { name: 'Amigos' }).click()
  await expect(bia.getByRole('button', { name: 'Entrar no bolão' })).toBeVisible()
  expect(erros).toEqual([])
  await ca.close()
  await cb.close()
})

test('sem convite, dá para colar o link; e os alvos de toque têm 48 px', async ({ browser }) => {
  const sv = new BolaoLocal(CONVITE)
  const [c, p] = await aparelho(browser, sv)
  await p.goto('./')
  await p.getByRole('button', { name: 'Amigos' }).click()
  await p.getByLabel('Seu apelido no placar').fill('Caio')
  await p.getByLabel('Link do convite').fill('isso não é um link')
  await p.getByRole('button', { name: 'Entrar no bolão' }).click()
  await expect(p.getByRole('alert')).toHaveText('Cole o link inteiro que você recebeu.')
  await p.getByLabel('Link do convite').fill(`https://exemplo.test/geladeira-27/#convite=${CONVITE}`)
  await p.getByRole('button', { name: 'Entrar no bolão' }).click()
  await expect(p.getByLabel('Meu palpite para 2027')).toBeVisible()
  const pequenos = await p.locator('button:visible').evaluateAll((bs) => bs.map((b) => ({ t: b.textContent, r: b.getBoundingClientRect() })).filter((b) => b.r.width < 48 || b.r.height < 48).map((b) => b.t))
  expect(pequenos).toEqual([])
  // Sair pede confirmação e apaga a linha do servidor.
  await p.getByRole('button', { name: 'Sair do bolão' }).click()
  expect(sv.linhas()).toHaveLength(1)
  await p.getByRole('button', { name: 'Sair mesmo e apagar meus dados do placar' }).click()
  await expect(p.getByRole('button', { name: 'Entrar no bolão' })).toBeVisible()
  expect(sv.linhas()).toHaveLength(0)
  await c.close()
})

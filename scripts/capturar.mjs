// Tira capturas do build para a crítica visual. Uso: node scripts/capturar.mjs [filtro]
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const URL_APP = process.env.URL_APP ?? 'http://localhost:4173/geladeira-27/'
const filtro = process.argv[2] ?? ''
mkdirSync('capturas', { recursive: true })
const nav = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

const celular = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }
const notebook = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }
const registrar = (p) => p.getByRole('button', { name: 'Registrar lata' })
const varios = (n) => async (p) => {
  await registrar(p).evaluate((b, n) => { for (let i = 0; i < n; i++) b.click() }, n)
  await p.waitForTimeout(2600)
}

const cenas = [
  ['celular-dia', celular, 'dia', async () => {}],
  ['celular-jato', celular, 'dia', async (p) => { await varios(11)(p); await registrar(p).click(); await p.waitForTimeout(330) }],
  ['celular-anel', celular, 'dia', async (p) => {
    const c = await p.locator('.alcance').boundingBox()
    await p.mouse.move(c.x + c.width / 2, c.y + 90); await p.mouse.down(); await p.mouse.move(c.x + c.width / 2, c.y - 15, { steps: 10 }); await p.waitForTimeout(200)
  }],
  ['celular-noite', celular, 'noite', async (p) => { await p.getByRole('button', { name: 'Baly Original' }).click(); await varios(27)(p) }],
  ['celular-detalhes', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Detalhes' }).click(); await p.waitForTimeout(500) }],
  ['celular-ajustes', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Ajustes' }).click(); await p.waitForTimeout(500) }],
  ['notebook-dia', notebook, 'dia', varios(3)],
  ['notebook-noite', notebook, 'noite', async (p) => { await p.getByRole('button', { name: 'Baly Original' }).click(); await varios(148)(p) }],
].filter(([n]) => n.includes(filtro))

async function tirar([nome, tela, luz, agir]) {
  const c = await nav.newContext({ ...tela, locale: 'pt-BR', serviceWorkers: 'block' })
  await c.clock.install({ time: new Date('2027-01-05T15:00:00Z') })
  await c.addInitScript((luz) => localStorage.setItem('geladeira27:aparencia', JSON.stringify({ luz, qualidade: 'alta' })), luz)
  const p = await c.newPage()
  p.on('console', (m) => m.type() === 'error' && console.log(nome, m.text()))
  p.on('pageerror', (e) => console.log(nome, e.message))
  await p.goto(URL_APP)
  await p.locator('.cena3d[data-pronta="true"]').waitFor({ timeout: 20000 })
  await p.waitForTimeout(900)
  await agir(p)
  await p.screenshot({ path: `capturas/${nome}.png` })
  await c.close()
  console.log('ok', nome)
}
// Duas por vez: rápido sem sufocar a máquina.
while (cenas.length) await Promise.all(cenas.splice(0, 2).map(tirar))
await nav.close()

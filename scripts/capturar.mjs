// Tira capturas do build para a crítica visual. Uso: node scripts/capturar.mjs [filtro]
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { desenharFicticia } from './lata-ficticia.mjs'

const URL_APP = process.env.URL_APP ?? 'http://localhost:4173/geladeira-27/'
const filtro = process.argv[2] ?? ''
mkdirSync('capturas', { recursive: true })
const nav = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

const celular = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }
const baixo = { viewport: { width: 360, height: 680 }, deviceScaleFactor: 2, hasTouch: true }
const notebook = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }
const registrar = (p) => p.getByRole('button', { name: 'Registrar lata' })
const varios = (n) => async (p) => {
  await registrar(p).evaluate((b, n) => { for (let i = 0; i < n; i++) b.click() }, n)
  await p.waitForTimeout(2600)
}

const vitrine = async (p) => {
  await p.getByRole('button', { name: 'Catálogo' }).click()
  await p.getByRole('button', { name: 'Sabores do Brasil' }).click()
  await p.waitForTimeout(2500)
}
const rolar = (y) => async (p) => {
  await vitrine(p)
  await p.locator('dialog[aria-label="Sabores do Brasil"] .gaveta-conteudo').evaluate((e, y) => e.scrollTo(0, y), y)
  await p.waitForTimeout(300)
}
const sabor = (nome) => async (p) => {
  await vitrine(p)
  await p.getByRole('dialog', { name: 'Sabores do Brasil' }).getByText(nome, { exact: true }).click()
  await p.getByRole('dialog', { name: 'Sabores do Brasil' }).getByRole('button', { name: 'Fechar' }).click()
  await p.getByRole('button', { name: 'Fechar' }).click()
  await p.waitForTimeout(1500)
}
const recorte = async (p) => {
  const buffer = Buffer.from(await p.evaluate(desenharFicticia), 'base64')
  await p.getByRole('button', { name: 'Catálogo' }).click()
  await p.getByRole('button', { name: 'Editar Monster Original' }).click()
  await p.getByLabel('Escolher imagem').setInputFiles({ name: 'lata.png', mimeType: 'image/png', buffer })
  await p.waitForTimeout(1200)
}
const vestida = async (p) => {
  await recorte(p)
  await p.getByRole('button', { name: 'Usar esta foto' }).click()
  await p.getByRole('button', { name: 'Salvar produto' }).click()
  await p.getByRole('dialog', { name: 'Editar produto' }).waitFor({ state: 'detached' })
  await p.getByRole('button', { name: 'Fechar' }).click()
  await p.waitForTimeout(1500)
}

/** Bolão com participantes inventados e respostas prontas. */
const bolao = (agora, chegar) => async (p) => {
  const g = (apelido, latas, copos, palpite, eu = false, dono = false) => ({ id: apelido, apelido, latas, copos, ml: latas * 473 + copos * 250, palpite: agora < '2027-02' && !eu ? null : palpite, temPalpite: palpite !== null, eu, dono, enviadoEm: agora })
  const f = agora < '2027-02' ? 0.1 : agora < '2028' ? 0.45 : 1
  const n = (v) => Math.round(v * f)
  const placar = { agora, participantes: [g('Rafa', n(88), n(6), 100), g('Você aqui', n(44), n(9), 60, true, true), g('Duda', n(31), n(2), 30), g('Bento', n(12), 0, null)] }
  await p.route('https://bolao.exemplo.test/**', (r) => r.fulfill({ status: r.request().method() === 'OPTIONS' ? 204 : 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(placar) }))
  await p.goto(`${URL_APP}#convite=convite-de-captura`)
  await p.waitForTimeout(900)
  if (!chegar) return
  await p.getByLabel('Seu apelido no placar').fill('Você aqui')
  await p.getByRole('button', { name: 'Entrar no bolão' }).click()
  await p.waitForTimeout(700)
}

const cenas = [
  ['bolao-entrada', celular, 'dia', bolao('2027-01-05T15:00:00Z', false)],
  ['bolao-janeiro', celular, 'dia', bolao('2027-01-05T15:00:00Z', true)],
  ['bolao-junho', celular, 'noite', bolao('2027-06-10T15:00:00Z', true), '2027-06-10T15:00:00Z'],
  ['bolao-fim', notebook, 'dia', bolao('2028-01-02T15:00:00Z', true), '2028-01-02T15:00:00Z'],
  ['lata-real', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Pôr a lata real' }).click(); await p.waitForTimeout(500) }],
  ['lata-inteira', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Pôr a lata real' }).click(); await p.getByRole('button', { name: 'Lata inteira, com 4 fotos' }).click(); await p.waitForTimeout(500) }],
  ['foto-recorte', celular, 'dia', recorte],
  ['foto-ficha', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Catálogo' }).click(); await p.getByRole('button', { name: 'Editar Monster Original' }).click(); await p.waitForTimeout(700) }],
  ['foto-vestida', celular, 'dia', vestida],
  ['sabor-vitrine', celular, 'dia', vitrine],
  ['sabor-vitrine-2', celular, 'noite', rolar(900)],
  ['sabor-ultra', celular, 'dia', sabor('Ultra White')],
  ['sabor-mango', celular, 'dia', sabor('Mango Loco')],
  ['sabor-notebook', notebook, 'dia', sabor('Melancia')],
  ['celular-dia', celular, 'dia', async () => {}],
  ['celular-baixo', baixo, 'dia', async () => {}],
  ['sabor-baly', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Baly Tradicional' }).click(); await p.waitForTimeout(1500) }],
  ['celular-jato', celular, 'dia', async (p) => { await varios(11)(p); await registrar(p).click(); await p.waitForTimeout(330) }],
  ['celular-anel', celular, 'dia', async (p) => {
    const c = await p.locator('.alcance').boundingBox()
    await p.mouse.move(c.x + c.width / 2, c.y + 90); await p.mouse.down(); await p.mouse.move(c.x + c.width / 2, c.y - 15, { steps: 10 }); await p.waitForTimeout(200)
  }],
  ['celular-noite', celular, 'noite', async (p) => { await p.getByRole('button', { name: 'Baly Tradicional' }).click(); await varios(27)(p) }],
  ['celular-detalhes', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Detalhes' }).click(); await p.waitForTimeout(500) }],
  ['celular-ajustes', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Ajustes' }).click(); await p.waitForTimeout(500) }],
  ['lata-copia', celular, 'dia', async (p) => { await p.getByRole('button', { name: 'Ajustes' }).click(); await p.getByRole('button', { name: 'Fazer cópia' }).scrollIntoViewIfNeeded(); await p.waitForTimeout(400) }],
  ['notebook-dia', notebook, 'dia', varios(3)],
  ['notebook-noite', notebook, 'noite', async (p) => { await p.getByRole('button', { name: 'Baly Tradicional' }).click(); await varios(148)(p) }],
].filter(([n]) => n.includes(filtro))

async function tirar([nome, tela, luz, agir, data = '2027-01-05T15:00:00Z']) {
  const c = await nav.newContext({ ...tela, locale: 'pt-BR', serviceWorkers: 'block' })
  await c.clock.install({ time: new Date(data) })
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

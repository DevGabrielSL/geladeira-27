// Confere o app publicado em um navegador limpo, sem token: abre, registra, fecha e reabre offline.
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const URL_APP = process.env.URL_APP ?? 'https://devgabrielsl.github.io/geladeira-27/'
mkdirSync('capturas', { recursive: true })
const nav = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const c = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'pt-BR' })
const erros = []
const fora = new Set()
const vigiar = (p) => {
  p.on('console', (m) => m.type() === 'error' && erros.push(m.text()))
  p.on('pageerror', (e) => erros.push(e.message))
  p.on('request', (r) => !r.url().startsWith(URL_APP) && !/^(data|blob):/.test(r.url()) && fora.add(new URL(r.url()).origin))
}
let falhou = false
const conferir = (nome, ok, extra = '') => {
  falhou ||= !ok
  console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome} ${extra}`)
}

let p = await c.newPage()
vigiar(p)
const t0 = Date.now()
const r = await p.goto(URL_APP)
await p.getByRole('button', { name: 'Registrar lata' }).waitFor()
conferir('página abre', r.status() === 200, `(${r.status()}, utilizável em ${Date.now() - t0} ms)`)
conferir('HTTPS e CSP presentes', URL_APP.startsWith('https') && (await p.locator('meta[http-equiv="Content-Security-Policy"]').count()) === 1)
const m = await p.evaluate(async () => {
  const j = await (await fetch(document.querySelector('link[rel=manifest]').href)).json()
  const st = await Promise.all(j.icons.map(async (i) => (await fetch(i.src)).status))
  return { atalhos: j.shortcuts.length, icones: st.every((s) => s === 200) }
})
conferir('manifesto, ícones e atalhos', m.icones && m.atalhos === 2)
const escopo = await p.evaluate(async () => (await navigator.serviceWorker.ready).scope)
conferir('service worker no caminho do app', escopo === URL_APP)
await p.locator('.cena3d[data-pronta="true"]').waitFor({ timeout: 20000 })
conferir('lata 3D carregou', true)
await p.getByRole('button', { name: 'Ajustes' }).click()
conferir('conta sugerida pelo endereço', (await p.getByLabel('Conta do GitHub').inputValue()).length > 0)
await p.getByRole('button', { name: 'Fechar' }).click()
await p.reload()
await p.getByRole('button', { name: 'Registrar lata' }).waitFor()

await c.setOffline(true)
await p.getByRole('button', { name: 'Registrar lata' }).click()
await p.waitForFunction(() => document.querySelector('.contador')?.textContent === '1')
await p.waitForTimeout(300)
await p.screenshot({ path: 'capturas/no-ar.png' })
await p.close()
p = await c.newPage()
vigiar(p)
await p.goto(URL_APP)
await p.waitForFunction(() => document.querySelector('.contador')?.textContent === '1', undefined, { timeout: 8000 }).then(
  () => conferir('registrado offline, fechado e reaberto offline', true),
  () => conferir('registrado offline, fechado e reaberto offline', false),
)
await c.setOffline(false)
conferir('sem erros no console', erros.length === 0, erros.join(' | '))
conferir('sem pedidos a terceiros', fora.size === 0, [...fora].join(' '))
await nav.close()
process.exit(falhou ? 1 : 0)

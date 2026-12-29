// Mede abertura e fluidez com CPU 4x mais lenta e rede de celular. É laboratório, não um Android real.
import { chromium } from '@playwright/test'

const URL_APP = process.env.URL_APP ?? 'http://localhost:4173/geladeira-27/'
const nav = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const qualidade of ['alta', 'media', 'baixa']) {
  const c = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.6, serviceWorkers: 'block' })
  await c.addInitScript((q) => localStorage.setItem('geladeira27:aparencia', JSON.stringify({ luz: 'dia', qualidade: q })), qualidade)
  const p = await c.newPage()
  const cdp = await c.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1.2e6, uploadThroughput: 5e5 })
  const t0 = Date.now()
  await p.goto(URL_APP, { waitUntil: 'commit' })
  const botao = p.getByRole('button', { name: 'Registrar lata' })
  await botao.waitFor()
  const util = Date.now() - t0
  await p.locator('.cena3d[data-pronta="true"]').waitFor({ timeout: 30000 })
  const tresD = Date.now() - t0
  await p.waitForTimeout(800)
  const r = await botao.evaluate(async (b) => {
    const t = []
    const ini = performance.now()
    b.click()
    let gravou = 0
    await new Promise((fim) => {
      const passo = (agora) => {
        t.push(agora)
        if (!gravou && document.querySelector('.contador').textContent === '1') gravou = performance.now() - ini
        if (agora - ini > 2000) fim()
        else requestAnimationFrame(passo)
      }
      requestAnimationFrame(passo)
    })
    const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b)
    return { fps: Math.round(1000 / (d.reduce((a, b) => a + b) / d.length)), p95: Math.round(d[Math.floor(d.length * 0.95)]), gravou: Math.round(gravou) }
  })
  console.log(`${qualidade}: registro utilizável em ${util} ms, 3D em ${tresD} ms, toque->tela ${r.gravou} ms, ${r.fps} fps, quadro p95 ${r.p95} ms`)
  await c.close()
}
await nav.close()

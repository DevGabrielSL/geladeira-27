// Gera os PNGs do PWA a partir de public/icone.svg usando o Chrome instalado.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/icone.svg', 'utf8')
const nav = await chromium.launch({ channel: 'chrome' })
for (const [nome, lado, escala] of [
  ['icone-192', 192, 1.18],
  ['icone-512', 512, 1.18],
  ['icone-mascara-512', 512, 1],
]) {
  const p = await nav.newPage({ viewport: { width: lado, height: lado } })
  // A versão comum tem cantos arredondados; a mascarável ocupa o quadro todo.
  const raio = nome.includes('mascara') ? 0 : lado * 0.2
  await p.setContent(`<style>body{margin:0;background:transparent}div{width:${lado}px;height:${lado}px;overflow:hidden;border-radius:${raio}px;background:#cfe4ec}svg{width:100%;height:100%;display:block;transform:scale(${escala})}</style><div>${svg}</div>`)
  writeFileSync(`public/${nome}.png`, await p.screenshot({ omitBackground: true }))
  await p.close()
}
await nav.close()

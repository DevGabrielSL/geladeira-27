import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const BASE = '/geladeira-27/'

/** Só uma origem https exata entra na CSP. */
const URL_BOLAO = process.env['VITE_URL_BOLAO'] ?? ''
if (URL_BOLAO && !/^https:\/\/[a-z0-9.-]+$/.test(URL_BOLAO)) throw new Error('VITE_URL_BOLAO precisa ser uma origem https, sem caminho.')

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self' https://api.github.com${URL_BOLAO ? ` ${URL_BOLAO}` : ''}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** CSP só no build: o servidor de desenvolvimento injeta scripts embutidos. */
function csp(): Plugin {
  return {
    name: 'geladeira-csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    ],
  }
}

/** Gera o service worker com a lista exata de arquivos deste build. */
function serviceWorker(): Plugin {
  return {
    name: 'geladeira-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_op, pacote) {
      const publicos = ['manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'icone-mascara-512.png', 'icone.svg']
      const arquivos = [...Object.keys(pacote).filter((f) => !f.endsWith('.map')), ...publicos].sort()
      const h = createHash('sha256')
      for (const nome of Object.keys(pacote).sort()) {
        const a = pacote[nome]!
        h.update(nome).update(a.type === 'chunk' ? a.code : a.source)
      }
      for (const p of publicos) h.update(readFileSync(`public/${p}`))
      const molde = readFileSync('src/sw.js', 'utf8')
      h.update(molde)
      const fonte = molde
        .replace('__VERSAO__', h.digest('hex').slice(0, 12))
        .replace("'__ARQUIVOS__'", JSON.stringify(arquivos.filter((f) => f !== 'index.html')))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: fonte })
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [react(), tailwindcss(), csp(), serviceWorker()],
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1000 },
  test: { include: ['testes/**/*.test.ts'], environment: 'node', env: { VITE_URL_BOLAO: 'https://bolao.exemplo.test' }, setupFiles: ['testes/preparo.ts'], maxWorkers: 2, testTimeout: 60000 },
})

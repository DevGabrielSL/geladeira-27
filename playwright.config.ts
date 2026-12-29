import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 30000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173/geladeira-27/',
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    timezoneId: 'Asia/Tokyo', // de propósito: o app precisa ignorar o fuso do aparelho
    locale: 'pt-BR',
    launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/geladeira-27/', reuseExistingServer: true },
})

/** Troca de versão do app: avisa, e só troca quando não atrapalha um registro. */
import { create } from 'zustand'
import { useLoja } from './loja'

export const useVersao = create<{ nova: boolean; trocando: boolean }>(() => ({ nova: false, trocando: false }))

let reg: ServiceWorkerRegistration | null = null

/** Recarrega já na versão nova. Os registros ficam no banco do aparelho, que não muda. */
export function trocarVersao(): void {
  if (useVersao.getState().trocando) return
  useVersao.setState({ trocando: true })
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  if (!reg?.waiting) return location.reload()
  reg.waiting.postMessage('ATUALIZAR')
  // Se o navegador não avisar da troca, recarregar resolve do mesmo jeito.
  setTimeout(() => location.reload(), 5000)
}

export async function instalarVersao(): Promise<void> {
  const base = import.meta.env.BASE_URL
  reg = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => null)
  if (!reg) return
  const r = reg
  // Sem controlador é a primeira instalação: não há versão antiga para trocar.
  const avisar = () => {
    if (r.waiting && navigator.serviceWorker.controller) useVersao.setState({ nova: true })
  }
  const acompanhar = (sw: ServiceWorker | null) => sw?.addEventListener('statechange', avisar)
  avisar()
  acompanhar(r.installing)
  r.addEventListener('updatefound', () => acompanhar(r.installing))
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return void r.update().catch(() => undefined)
    // Em segundo plano a troca é invisível. Com algo aberto ou a desfazer, espera.
    if (r.waiting && !document.querySelector('dialog[open]') && !useLoja.getState().lotes.some((l) => l.ate > Date.now())) trocarVersao()
  })
}

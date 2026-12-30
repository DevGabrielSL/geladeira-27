import '@fontsource-variable/anybody/wdth.css'
import '@fontsource-variable/instrument-sans/wdth.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { prepararLetras } from './cena/fotos'
import { iniciarBolao } from './estado/bolao'
import { iniciar, registrar, useLoja } from './estado/loja'
import './estilo.css'
import { favoritos } from './nucleo/catalogo'

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// O nome entra no rótulo assim que a fonte chega. Sem ela, a lata continua valendo.
prepararLetras()
  .then(() => useLoja.setState((s) => ({ fotosProntas: s.fotosProntas + 1 })))
  .catch(() => undefined)

/** Atalhos do ícone: registram o favorito e deixam o desfazer à mão. */
async function atalho(): Promise<void> {
  const url = new URL(location.href)
  const n = Number(url.searchParams.get('registrar'))
  if (n !== 1 && n !== 2) return
  // Limpa o endereço antes de gravar: recarregar a página não registra de novo.
  history.replaceState(null, '', url.pathname)
  const produto = favoritos(useLoja.getState().produtos)[n - 1]
  if (produto) await registrar({ produto, recipiente: 'lata' })
}

void iniciar()
  .then(atalho)
  .catch(() => useLoja.setState({ falha: 'O atalho não conseguiu registrar. Registre pela tela.' }))
  // Depois de tudo: o bolão nunca atrasa nem impede um registro.
  .then(iniciarBolao)
  .catch(() => undefined)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void instalar())
}

/** A versão nova entra com o app em segundo plano, nunca no meio de um registro. */
async function instalar(): Promise<void> {
  const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null)
  if (!reg) return
  let trocando = false
  navigator.serviceWorker.addEventListener('controllerchange', () => trocando && location.reload())
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return void reg.update().catch(() => undefined)
    if (reg.waiting && !document.querySelector('dialog[open]')) {
      trocando = true
      reg.waiting.postMessage('ATUALIZAR')
    }
  })
}

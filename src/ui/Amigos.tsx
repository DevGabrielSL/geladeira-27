import { useEffect, useState, type FormEvent } from 'react'
import { entrar, enviarResumo, linkDoConvite, palpitar, receberConvite, remover, sair, useBolao } from '../estado/bolao'
import { APELIDO_MAXIMO, classificar, limparApelido, PALPITE_MAXIMO, PRAZO_PALPITE, totalDe, type Classificado } from '../nucleo/bolao'
import { textoDia, textoHora } from '../nucleo/tempo'
import { Gaveta, lerNumero } from './pecas'

const texto = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Algo deu errado. Tente de novo.')
const quando = (iso: string) => {
  const dia = textoDia(iso)
  return `${dia === 'Hoje' || dia === 'Ontem' ? dia.toLowerCase() : dia.toLowerCase().replace(/^[^,]+, /, 'em ')} às ${textoHora(iso)}`
}
const litros = (ml: number) => (ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
const restam = (n: number) => (n === 1 ? 'resta 1' : `restam ${n}`)
const ficou = (n: number) => (n === 0 ? 'acertou em cheio' : `ficou a ${n}`)

/** No iPhone, o app instalado não enxerga o que foi salvo no Safari. */
const iphoneNoSafari = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

function Entrada() {
  const convite = useBolao((s) => s.convite)
  const [link, setLink] = useState('')
  const [apelido, setApelido] = useState('')
  const [erro, setErro] = useState('')
  const [indo, setIndo] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (indo) return
    setErro('')
    if (!convite && !(await receberConvite(link))) return setErro('Cole o link inteiro que você recebeu.')
    const nome = limparApelido(apelido)
    if (!nome) return setErro(`Use um apelido de 2 a ${APELIDO_MAXIMO} caracteres.`)
    setIndo(true)
    try {
      await entrar(nome)
    } catch (x) {
      setErro(texto(x))
      setIndo(false)
    }
  }

  return (
    <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
      <p>Cada um dá um palpite do próprio total de 2027. No fim do ano, ganha quem ficar mais perto sem passar.</p>
      {iphoneNoSafari() && <p className="ajuda">No iPhone, toque em Compartilhar e em Adicionar à Tela de Início antes de entrar. Depois abra o app instalado e cole o link aqui.</p>}
      {!convite && (
        <label className="campo">
          <span>Link do convite</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} />
        </label>
      )}
      <label className="campo">
        <span>Seu apelido no placar</span>
        <input value={apelido} maxLength={APELIDO_MAXIMO} onChange={(e) => setApelido(e.target.value)} autoComplete="off" />
      </label>
      <p className="ajuda">O grupo vê seu apelido, o número de latas e copos, os litros de 2027 e quando o app enviou os dados. Horários, sabores, preços e notas ficam só com você.</p>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <button className="botao-principal" disabled={indo}>
        {indo ? 'Entrando…' : 'Entrar no bolão'}
      </button>
    </form>
  )
}

function MeuPalpite({ eu, aberto }: { eu: Classificado; aberto: boolean }) {
  const [valor, setValor] = useState(eu.palpite === null ? '' : String(eu.palpite))
  const [aviso, setAviso] = useState<{ erro: boolean; t: string } | null>(null)
  const n = lerNumero(valor)
  const total = totalDe(eu)

  if (!aberto) {
    if (eu.palpite === null) return <p className="ajuda">O prazo dos palpites acabou. Seu total aparece no placar, mas não disputa.</p>
    return <p>{total > eu.palpite ? `Você passou do seu palpite de ${eu.palpite}.` : `Seu palpite é ${eu.palpite}, ${restam(eu.palpite - total)}.`}</p>
  }
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (n === null || !Number.isInteger(n) || n > PALPITE_MAXIMO) return setAviso({ erro: true, t: `Use um número inteiro de 0 a ${PALPITE_MAXIMO}.` })
    try {
      await palpitar(n)
      setAviso({ erro: false, t: 'Palpite guardado.' })
    } catch (x) {
      setAviso({ erro: true, t: texto(x) })
    }
  }
  return (
    <form className="palpite" onSubmit={(e) => void enviar(e)} noValidate>
      <label className="campo">
        <span>Meu palpite para 2027</span>
        <input inputMode="numeric" value={valor} onChange={(e) => (setValor(e.target.value), setAviso(null))} />
      </label>
      <button className="botao">{eu.palpite === null ? 'Guardar palpite' : 'Mudar palpite'}</button>
      <p className="ajuda">
        {n !== null && n > 0 && n <= PALPITE_MAXIMO ? `Dá cerca de ${(n / (365 / 7)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por semana. ` : ''}
        Conta latas e copos. É um teto, não uma meta: quem passa sai da disputa. Ninguém vê até 31 de janeiro, e até lá dá para mudar.
      </p>
      {aviso && (
        <p className={aviso.erro ? 'erro' : 'certo'} role={aviso.erro ? 'alert' : 'status'}>
          {aviso.t}
        </p>
      )}
    </form>
  )
}

const FALA = { 'sem-palpite': 'Sem palpite', secreto: 'Palpite guardado', passou: 'Passou do palpite' }

function Regua({ p, acabou, removendo, aoRemover }: { p: Classificado; acabou: boolean; removendo: boolean; aoRemover: () => void }) {
  const [certeza, setCerteza] = useState(false)
  const total = totalDe(p)
  const cheio = p.palpite === null ? null : p.palpite === 0 ? (total > 0 ? 1 : 0) : Math.min(1, total / p.palpite)
  return (
    <li className="regua" data-eu={p.eu} data-situacao={p.situacao}>
      <div className="regua-topo">
        <b>
          {p.posicao !== null && <span className="posicao">{p.posicao}º</span>}
          {p.apelido}
          {p.eu && <small> você</small>}
        </b>
        <strong>{total}</strong>
      </div>
      {cheio !== null && (
        <svg className="tubo" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden>
          <rect width="100" height="6" className="tubo-fundo" />
          <rect width={cheio * 100} height="6" className="tubo-liquido" />
        </svg>
      )}
      <p>
        {p.situacao === 'dentro' ? `Palpite ${p.palpite}, ${(acabou ? ficou : restam)(p.palpite! - total)}` : p.situacao === 'passou' ? `${FALA.passou}, que era ${p.palpite}` : FALA[p.situacao]}
        <br />
        {quantos(p.latas, 'lata', 'latas')}, {quantos(p.copos, 'copo', 'copos')}, {litros(p.ml)} L
        <br />
        {p.enviadoEm ? `Atualizado ${quando(p.enviadoEm)}` : 'Ainda não enviou'}
      </p>
      {removendo && !p.eu && (
        <button type="button" className="botao-texto" onBlur={() => setCerteza(false)} onClick={() => (certeza ? aoRemover() : setCerteza(true))}>
          {certeza ? `Remover ${p.apelido} mesmo` : `Remover ${p.apelido}`}
        </button>
      )}
    </li>
  )
}

function Dentro() {
  const { placar, convite, falha } = useBolao()
  const [aviso, setAviso] = useState('')
  const [saindo, setSaindo] = useState(false)
  const [removendo, setRemovendo] = useState(false)
  useEffect(() => void enviarResumo(true), [])
  if (!placar) return <p className="vazio">{falha || 'Buscando o placar…'}</p>

  const { lista, acabou, faltaEnviar } = classificar(placar)
  const eu = lista.find((p) => p.eu)
  const aberto = Date.now() < PRAZO_PALPITE
  const primeiros = lista.filter((p) => p.posicao === 1).map((p) => p.apelido)
  const tentar = (f: () => Promise<void>) => f().catch((e: unknown) => setAviso(texto(e)))

  const convidar = async () => {
    if (!convite) return
    const url = linkDoConvite(convite)
    try {
      if (navigator.share) await navigator.share({ title: 'Geladeira 27', text: 'Entra no nosso bolão de energéticos de 2027:', url })
      else {
        await navigator.clipboard.writeText(url)
        setAviso('Link copiado. Mande só para quem vai participar.')
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setAviso(`Copie o link: ${url}`)
    }
  }

  return (
    <>
      {falha && (
        <p className="erro" role="alert">
          {falha} Este é o placar de {quando(placar.agora)}.
        </p>
      )}
      {acabou && (
        <p className="resultado">
          {primeiros.length === 0 ? 'Ninguém terminou dentro do palpite.' : `${primeiros.join(' e ')} ${primeiros.length === 1 ? 'venceu' : 'venceram'} o bolão.`}
          {faltaEnviar.length > 0 && <small>Resultado provisório. Falta abrir o app: {faltaEnviar.join(', ')}.</small>}
        </p>
      )}
      {eu && !acabou && <MeuPalpite eu={eu} aberto={aberto} />}
      <section className="bloco">
        <h3>{acabou ? 'Resultado' : 'Placar'}</h3>
        {!acabou && <p className="ajuda">Em ordem alfabética até o fim do ano. A posição só sai em 1º de janeiro de 2028.</p>}
        <ul>
          {lista.map((p) => (
            <Regua key={p.id} p={p} acabou={acabou} removendo={removendo} aoRemover={() => void tentar(() => remover(p.id))} />
          ))}
        </ul>
      </section>
      {convite && !acabou && (
        <button type="button" className="botao-principal" onClick={() => void convidar()}>
          Convidar amigos
        </button>
      )}
      <p className="ajuda" role="status">
        {aviso}
      </p>
      {eu?.dono && lista.length > 1 && (
        <button type="button" className="botao-texto" aria-pressed={removendo} onClick={() => setRemovendo(!removendo)}>
          {removendo ? 'Parar de remover' : 'Remover alguém'}
        </button>
      )}
      <button type="button" className="botao-texto" onBlur={() => setSaindo(false)} onClick={() => (saindo ? void tentar(sair) : setSaindo(true))}>
        {saindo ? 'Sair mesmo e apagar meus dados do placar' : 'Sair do bolão'}
      </button>
    </>
  )
}

export function Amigos({ aoFechar }: { aoFechar: () => void }) {
  const dentro = useBolao((s) => s.dentro)
  const falha = useBolao((s) => s.falha)
  return (
    <Gaveta titulo="Bolão dos amigos" aoFechar={aoFechar}>
      {!dentro && falha && (
        <p className="erro" role="alert">
          {falha}
        </p>
      )}
      {dentro ? <Dentro /> : <Entrada />}
    </Gaveta>
  )
}

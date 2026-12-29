import {
  confirmar,
  contarFotosPorEnviar,
  contarPendentes,
  fotosPorEnviar,
  gravarFoto,
  idsDasFotos,
  incorporar,
  lerMeta,
  marcarEnviada,
  todos,
  type ItemDe,
  type Loja,
} from '../armazem/banco'
import { iguais } from '../nucleo/fusao'
import { ANO_INICIAL, anoDe } from '../nucleo/tempo'
import type { Produto, Registro } from '../nucleo/tipos'
import { ehProduto, ehRegistro } from '../nucleo/validar'
import { desserializar, ErroSync, GitHub, serializar, type Acesso, type CodigoErro } from './github'

export type EstadoSync =
  | { fase: 'local' } // salvo só no aparelho, sem conta conectada
  | { fase: 'pendente'; quantos: number; offline: boolean }
  | { fase: 'sincronizando' }
  | { fase: 'sincronizado'; em: number }
  | { fase: 'erro'; codigo: CodigoErro; mensagem: string }

interface Alvo<L extends Loja> {
  loja: L
  caminho: string
  tipo: string
  valido: (v: unknown) => v is ItemDe<L>
  pertence: (item: ItemDe<L>) => boolean
}

const TENTATIVAS = 6
const TRAVA = 'geladeira27:sync'

export interface Opcoes {
  aoMudarEstado: (e: EstadoSync) => void
  aoMudarDados: (loja: Loja) => void
  /** Só os testes encurtam as esperas. */
  escala?: number
}

const restantes = async () => (await contarPendentes(['registros', 'registros_teste', 'produtos'])) + (await contarFotosPorEnviar())
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

async function comTrava<T>(f: () => Promise<T>): Promise<T> {
  // Uma única gravação por vez, mesmo com o app aberto em duas janelas.
  if (typeof navigator !== 'undefined' && navigator.locks) return (await navigator.locks.request(TRAVA, f)) as T
  return f()
}

export class Motor {
  private readonly op: Opcoes
  private readonly escala: number
  private rodando: Promise<void> | null = null
  private deNovo = false
  private relogio: ReturnType<typeof setTimeout> | null = null
  private primeiroPedido = 0
  private falhas = 0

  constructor(op: Opcoes) {
    this.op = op
    this.escala = op.escala ?? 1
  }

  /** Agenda a sincronização juntando registros feitos em sequência em um commit. */
  agendar(): void {
    const agora = Date.now()
    if (!this.relogio) this.primeiroPedido = agora
    else clearTimeout(this.relogio)
    const espera = Math.min(3000, Math.max(0, this.primeiroPedido + 12000 - agora)) * this.escala
    this.relogio = setTimeout(() => void this.sincronizar(), espera)
  }

  /** Nunca rejeita: o resultado chega por aoMudarEstado. */
  sincronizar(): Promise<void> {
    if (this.relogio) clearTimeout(this.relogio)
    this.relogio = null
    if (this.rodando) {
      this.deNovo = true
      return this.rodando
    }
    this.rodando = this.ciclo().finally(() => {
      this.rodando = null
    })
    return this.rodando
  }

  parar(): void {
    if (this.relogio) clearTimeout(this.relogio)
    this.relogio = null
  }

  private async ciclo(): Promise<void> {
    do {
      this.deNovo = false
      try {
        const acesso = await lerMeta<Acesso>('acesso')
        if (!acesso) {
          this.op.aoMudarEstado({ fase: 'local' })
          return
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          await this.informarPendente(true)
          return
        }
        this.op.aoMudarEstado({ fase: 'sincronizando' })
        await comTrava(() => this.passar(new GitHub(acesso)))
        this.falhas = 0
        if ((await restantes()) > 0) this.deNovo = true // algo foi gravado durante a passagem
        else this.op.aoMudarEstado({ fase: 'sincronizado', em: Date.now() })
      } catch (e) {
        await this.tratar(e)
        return
      }
    } while (this.deNovo)
  }

  private async informarPendente(offline: boolean): Promise<void> {
    const quantos = await restantes()
    this.op.aoMudarEstado({ fase: 'pendente', quantos, offline })
  }

  private async tratar(e: unknown): Promise<void> {
    const erro = e instanceof ErroSync ? e : new ErroSync('rede', 'Não foi possível sincronizar agora.')
    this.falhas++
    const passageiro = erro.codigo === 'rede' || erro.codigo === 'conflito' || erro.codigo === 'limite'
    if (passageiro) {
      const espera = Math.max(erro.esperarMs, Math.min(300000, 5000 * 2 ** (this.falhas - 1)))
      this.parar()
      this.primeiroPedido = Date.now()
      this.relogio = setTimeout(() => void this.sincronizar(), espera * this.escala)
    }
    const semRede = typeof navigator !== 'undefined' && navigator.onLine === false
    if (semRede) await this.informarPendente(true).catch(() => undefined)
    else this.op.aoMudarEstado({ fase: 'erro', codigo: erro.codigo, mensagem: erro.message })
  }

  private async passar(api: GitHub): Promise<void> {
    await this.alinhar(api, {
      loja: 'produtos',
      caminho: 'dados/catalogo.json',
      tipo: 'catalogo',
      valido: ehProduto,
      pertence: (_: Produto) => true,
    })

    const anoAtual = anoDe()
    const anos = new Set((await todos('registros')).map((r) => anoDe(r.consumidoEm)))
    for (let a = ANO_INICIAL; a <= anoAtual; a++) anos.add(a)
    for (const ano of [...anos].sort()) {
      await this.alinhar(api, {
        loja: 'registros',
        caminho: `dados/${ano}.json`,
        tipo: `registros-${ano}`,
        valido: ehRegistro,
        pertence: (r: Registro) => anoDe(r.consumidoEm) === ano,
      })
    }

    // Testes têm arquivo próprio e nunca entram em dados/2027.json.
    if (anoAtual < ANO_INICIAL || (await todos('registros_teste')).length > 0) {
      await this.alinhar(api, {
        loja: 'registros_teste',
        caminho: 'dados/teste.json',
        tipo: 'registros-teste',
        valido: ehRegistro,
        pertence: (_: Registro) => true,
      })
    }

    // Por último: uma foto pesada ou com problema nunca segura um registro.
    await this.fotos(api)
  }

  private async fotos(api: GitHub): Promise<void> {
    const saindo = await fotosPorEnviar()
    if (saindo.length > 0) await api.repositorio() // foto só sai para repositório privado
    for (const f of saindo) {
      await this.insistir(() => api.gravarFoto(f.id, f.bytes))
      await marcarEnviada(f.id)
    }
    const aqui = new Set(await idsDasFotos())
    let chegou = false
    for (const { foto, arquivadoEm } of await todos('produtos')) {
      if (!foto || arquivadoEm || aqui.has(foto)) continue
      const bytes = await api.lerFoto(foto)
      if (!bytes) continue // o outro aparelho ainda não terminou de enviar
      await gravarFoto({ id: foto, bytes, enviada: 1 })
      aqui.add(foto)
      chegou = true
    }
    if (chegou) this.op.aoMudarDados('produtos')
  }

  /** Em conflito, espera um pouco e refaz. O acaso evita colidir no mesmo ritmo. */
  private async insistir<T>(f: () => Promise<T>): Promise<T> {
    for (let tentativa = 1; ; tentativa++) {
      try {
        return await f()
      } catch (e) {
        if (!(e instanceof ErroSync) || e.codigo !== 'conflito' || tentativa >= TENTATIVAS) throw e
        await dormir((300 * 2 ** (tentativa - 1) + Math.random() * 400) * this.escala)
      }
    }
  }

  /** Lê sem cache, funde por id, grava com o sha lido. Em conflito, relê e refaz. */
  private alinhar<L extends Loja>(api: GitHub, alvo: Alvo<L>): Promise<void> {
    return this.insistir(async () => {
      const arquivo = await api.ler(alvo.caminho)
      const remotos = arquivo ? desserializar(arquivo.texto, alvo.tipo, alvo.valido) : []
      const { itens, mudou } = await incorporar(alvo.loja, remotos)
      if (mudou) this.op.aoMudarDados(alvo.loja)
      const meus = itens.filter(alvo.pertence)

      if (iguais(meus, remotos)) {
        await confirmar(alvo.loja, meus)
        return
      }
      const antes = new Map(remotos.map((r) => [r.id, r.atualizadoEm]))
      const n = meus.filter((m) => antes.get(m.id) !== m.atualizadoEm).length
      await api.gravar(alvo.caminho, serializar(alvo.tipo, meus), arquivo?.sha ?? null, `${alvo.tipo}: ${n} ${n === 1 ? 'alteração' : 'alterações'}`)
      await confirmar(alvo.loja, meus)
    })
  }
}

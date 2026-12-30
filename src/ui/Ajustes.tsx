import { useEffect, useState, type FormEvent } from 'react'
import { gravarMeta, lerMeta, todos } from '../armazem/banco'
import { gerarCopia } from '../armazem/copia'
import { apagarToken, conectar, motor, renomearAparelho, restaurarCopia, testarConexao, useLoja, usarTeste } from '../estado/loja'
import { ANO_INICIAL, anoDe, diaDe, textoHora } from '../nucleo/tempo'
import type { Registro } from '../nucleo/tipos'
import { ErroSync, REPO_PADRAO } from '../sync/github'
import { Gaveta, Opcoes } from './pecas'
import { preferir, somDeAbrir, usePreferencias } from './preferencias'

/** O dono vem do endereço do site: nenhum nome fica escrito no código. */
const donoPadrao = () => /^([a-z\d-]+)\.github\.io$/i.exec(location.hostname)?.[1] ?? ''

const URL_TOKEN = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'Geladeira 27',
  description: 'Leitura e escrita somente no repositório de dados da Geladeira 27.',
  expires_in: '366',
  contents: 'write',
})}`

const mensagem = (e: unknown) => (e instanceof ErroSync || e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.')

function Conectar({ aoConcluir }: { aoConcluir: () => void }) {
  const antiga = useLoja((s) => s.conexao)
  const [dono, setDono] = useState(antiga?.dono ?? donoPadrao())
  const [repo, setRepo] = useState(antiga?.repo ?? REPO_PADRAO)
  const [token, setToken] = useState('')
  const [validade, setValidade] = useState('')
  const [erro, setErro] = useState('')
  const [testando, setTestando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const t = token.trim()
    if (!dono.trim() || !repo.trim()) return setErro('Informe a conta e o repositório.')
    if (/^gh[a-z]_/.test(t)) return setErro('Este é um token clássico, que abre todos os seus repositórios. Crie um fine-grained token.')
    if (!t.startsWith('github_pat_')) return setErro('O token deve começar com github_pat_.')
    if (!validade) return setErro('Informe a data de expiração mostrada pelo GitHub.')
    if (validade <= diaDe()) return setErro('Essa data de expiração já passou.')
    setErro('')
    setTestando(true)
    try {
      await conectar({ dono: dono.trim(), repo: repo.trim(), token: t }, validade)
      setToken('')
      aoConcluir()
    } catch (x) {
      setErro(mensagem(x))
    } finally {
      setTestando(false)
    }
  }

  return (
    <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate autoComplete="off">
      <ol className="passos">
        <li>
          <a href={URL_TOKEN} target="_blank" rel="noopener noreferrer">
            Abra a criação de token no GitHub
          </a>
          . Nome, validade e permissão já vão preenchidos.
        </li>
        <li>
          Em <b>Repository access</b>, escolha <b>Only select repositories</b> e marque só <b>{repo || REPO_PADRAO}</b>.
        </li>
        <li>
          Em <b>Permissions</b>, confira <b>Contents: Read and write</b>. Metadata entra sozinha. Não ative mais nada.
        </li>
        <li>Gere o token, copie e cole abaixo. Ele fica só neste aparelho.</li>
      </ol>
      <div className="dupla">
        <label className="campo">
          <span>Conta do GitHub</span>
          <input value={dono} onChange={(e) => setDono(e.target.value)} autoCapitalize="none" spellCheck={false} />
        </label>
        <label className="campo">
          <span>Repositório privado</span>
          <input value={repo} onChange={(e) => setRepo(e.target.value)} autoCapitalize="none" spellCheck={false} />
        </label>
      </div>
      <label className="campo">
        <span>Token</span>
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} placeholder="github_pat_…" />
      </label>
      <label className="campo">
        <span>Expira em</span>
        <input type="date" value={validade} min={diaDe()} onChange={(e) => setValidade(e.target.value)} />
      </label>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <button className="botao-principal" disabled={testando}>
        {testando ? 'Testando leitura e escrita…' : 'Testar e conectar'}
      </button>
    </form>
  )
}

function baixar(nome: string, tipo: string, texto: string): void {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const celula = (v: unknown) => {
  const t = v === null || v === undefined ? '' : String(v)
  // Aspas simples neutralizam fórmulas ao abrir o CSV em uma planilha.
  const s = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function Ajustes({ aoFechar }: { aoFechar: () => void }) {
  const { conexao, sync, sincronizadoEm, testeManual, dispositivo } = useLoja()
  const prefs = usePreferencias()
  const [trocando, setTrocando] = useState(false)
  const [aviso, setAviso] = useState('')
  const [nome, setNome] = useState(dispositivo)
  const antesDoAno = anoDe() < ANO_INICIAL
  const [copiaEm, setCopiaEm] = useState<string | null>(null)
  const [avisoCopia, setAvisoCopia] = useState('')
  useEffect(() => void lerMeta<string>('copiaEm').then((v) => v && setCopiaEm(v), () => undefined), [])

  const copiar = async () => {
    try {
      const texto = await gerarCopia()
      baixar(`geladeira-27-copia-${diaDe()}.json`, 'application/json', texto)
      await gravarMeta('copiaEm', diaDe())
      setCopiaEm(diaDe())
      setAvisoCopia('Cópia enviada para os downloads. Guarde também fora do celular.')
    } catch {
      setAvisoCopia('Não deu para gerar a cópia. Libere espaço no aparelho e tente de novo.')
    }
  }
  const restaurar = async (f: File) => {
    try {
      const r = await restaurarCopia(await f.text())
      setAvisoCopia(`Cópia restaurada: ${r.registros} ${r.registros === 1 ? 'registro novo' : 'registros novos'} e ${r.fotos} ${r.fotos === 1 ? 'lata' : 'latas'}. Nada foi duplicado.`)
    } catch (e) {
      setAvisoCopia(mensagem(e))
    }
  }

  const testar = async () => {
    setAviso('Testando…')
    try {
      await testarConexao()
      setAviso(`Leitura e escrita confirmadas às ${textoHora(new Date())}.`)
      void motor.sincronizar()
    } catch (e) {
      setAviso(mensagem(e))
    }
  }

  const exportarCsv = async () => {
    const [registros, registrosTeste, produtos] = await Promise.all([todos('registros'), todos('registros_teste'), todos('produtos')])
    const mapa = new Map(produtos.map((p) => [p.id, p]))
    const linha = (tipo: string) => (r: Registro) => {
      const p = mapa.get(r.produtoId)
      return [tipo, r.consumidoEm, p?.marca, p?.nome, r.recipiente, r.ml, r.cafeinaMg, r.preco === null ? '' : String(r.preco).replace('.', ','), r.nota, r.dispositivo, r.id].map(celula).join(';')
    }
    const vivos = (l: Registro[]) => l.filter((r) => !r.excluidoEm)
    const csv = ['conjunto;consumidoEm;marca;sabor;recipiente;ml;cafeinaMg;preco;nota;dispositivo;id', ...vivos(registros).map(linha('real')), ...vivos(registrosTeste).map(linha('teste'))]
    baixar(`geladeira-27-${diaDe()}.csv`, 'text/csv;charset=utf-8', `\uFEFF${csv.join('\r\n')}`)
  }

  return (
    <Gaveta titulo="Ajustes" aoFechar={aoFechar}>
      <section className="bloco">
        <h3>Sincronização</h3>
        {conexao && !trocando ? (
          <>
            <p>
              Conectado a{' '}
              <b>
                {conexao.dono}/{conexao.repo}
              </b>
              .{conexao.validade && ` O token expira em ${conexao.validade.split('-').reverse().join('/')}.`}
              {sincronizadoEm && ` Última confirmação do GitHub às ${textoHora(new Date(sincronizadoEm))}.`}
            </p>
            {sync.fase === 'erro' && (
              <p className="erro" role="alert">
                {sync.mensagem}
              </p>
            )}
            <div className="botoes">
              <button type="button" className="botao" onClick={() => void testar()}>
                Testar conexão
              </button>
              <button type="button" className="botao" onClick={() => setTrocando(true)}>
                Trocar token
              </button>
              <button type="button" className="botao" onClick={() => void apagarToken().then(() => setAviso('Token apagado deste aparelho. Seus registros continuam aqui. Para invalidá-lo de vez, revogue-o no GitHub.'))}>
                Apagar token
              </button>
            </div>
          </>
        ) : (
          <>
            {!conexao && <p>Seus registros estão salvos só neste aparelho. Conecte um repositório privado da sua conta no GitHub para ter cópia e usar em outros aparelhos. É opcional, e o bolão não precisa disso.</p>}
            <Conectar aoConcluir={() => (setTrocando(false), setAviso('Conectado. Leitura e escrita confirmadas.'))} />
          </>
        )}
        <p className="ajuda" role="status">
          {aviso}
        </p>
      </section>

      <section className="bloco">
        <h3>Aparência</h3>
        <Opcoes rotulo="Luz interna" valor={prefs.luz} opcoes={[{ valor: 'auto', texto: 'Pela hora' }, { valor: 'dia', texto: 'Acesa' }, { valor: 'noite', texto: 'Baixa' }]} aoMudar={(luz) => preferir({ luz })} />
        <Opcoes
          rotulo="Qualidade da lata"
          valor={prefs.qualidade}
          opcoes={[{ valor: 'auto', texto: 'Automática' }, { valor: 'alta', texto: 'Alta' }, { valor: 'media', texto: 'Média' }, { valor: 'baixa', texto: 'Leve' }, { valor: '2d', texto: 'Sem 3D' }]}
          aoMudar={(qualidade) => preferir({ qualidade, medida: null })}
        />
        <label className="marcar">
          <input
            type="checkbox"
            checked={prefs.som}
            onChange={(e) => {
              preferir({ som: e.target.checked })
              somDeAbrir()
            }}
          />
          <span>Som ao abrir a lata</span>
        </label>
      </section>

      <section className="bloco">
        <h3>Dados</h3>
        <p>
          A cópia guarda registros, sabores e as fotos das latas em um arquivo só. {copiaEm ? `Última cópia: ${copiaEm.split('-').reverse().join('/')}.` : 'Você ainda não fez nenhuma.'}
          {!conexao && ' Sem o GitHub, ela é a única forma de recuperar tudo se o celular quebrar ou sumir.'}
        </p>
        <div className="botoes">
          <button type="button" className="botao" onClick={() => void copiar()}>
            Fazer cópia
          </button>
          <label className="botao arquivo">
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void restaurar(f)
              }}
            />
            Restaurar cópia
          </label>
          <button type="button" className="botao" onClick={() => void exportarCsv()}>
            Exportar CSV
          </button>
        </div>
        <p className="ajuda" role="status">
          {avisoCopia}
        </p>
        {antesDoAno ? (
          <p className="ajuda">O modo de teste fica ligado até 31/12/2026. À meia-noite de São Paulo, 2027 começa do zero e os testes ficam separados.</p>
        ) : (
          <label className="marcar">
            <input type="checkbox" checked={testeManual} onChange={(e) => void usarTeste(e.target.checked)} />
            <span>Modo de teste: não conta em 2027</span>
          </label>
        )}
        <label className="campo">
          <span>Nome deste aparelho</span>
          <input value={nome} maxLength={30} onChange={(e) => setNome(e.target.value)} onBlur={() => void renomearAparelho(nome)} />
        </label>
      </section>
    </Gaveta>
  )
}

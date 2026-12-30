# Geladeira 27

PWA pessoal para registrar energéticos em 2027. Funciona offline e sincroniza com um repositório privado do GitHub.

Este repositório tem **somente código**. Registros e fotos ficam em outro repositório, privado.

## Rodar

```sh
npm ci
npm run dev        # desenvolvimento
npm test           # unidade: fusão, 409, fila, token, meia-noite e virada do ano
npm run build
npm run e2e        # ponta a ponta no Chrome, com o GitHub simulado
npm run segredos   # procura tokens e dados pessoais no código e no build
```

## Como um registro viaja

1. O gesto cria um UUID e grava no IndexedDB, junto com a marca de pendência, na mesma transação.
2. A tela muda e a animação começa.
3. Após 3 segundos sem novos registros, o app lê o arquivo do ano sem cache, funde por `id` e grava com o `sha` lido.
4. Em caso de 409 ou 422, relê, funde de novo e tenta outra vez, com espera crescente.
5. "Sincronizado" só aparece depois da resposta da API.

Regras da fusão: exclusão vence sempre; entre duas edições, vence a mais recente. Se o arquivo remoto estiver ilegível, o app para e não sobrescreve nada.

| Arquivo no repositório privado | Conteúdo |
|---|---|
| `dados/2027.json` | Registros do ano |
| `dados/catalogo.json` | Produtos |
| `fotos/<id>.jpg` | Fotos usadas como rótulo |
| `dados/teste.json` | Registros de teste, inclusive tudo antes de 01/01/2027 |

## Fotos das latas

Os rótulos que vêm no app são desenhos próprios, com marca e sabor escritos na fonte do app. Quem quiser a lata de verdade toca em "Pôr a lata real" e fotografa a sua, tudo no aparelho e sem internet:

- **Lata inteira, 4 fotos:** `src/cena/volta.ts` descobre a distância da câmera e o giro entre as fotos comparando o que duas vizinhas mostram em comum, corrige o encaixe da moldura, separa a sombra da tinta e monta o rótulo da volta toda.
- **Só a frente, 1 foto:** desenrola meia volta e repete atrás.

- A foto fica no aparelho. Se o GitHub estiver conectado, vai também para o repositório privado, e o app confirma que ele é privado antes de cada envio.
- **Nunca adicione fotos ou imagens de embalagens a este repositório.** Ele é público e a arte pertence às marcas. Os testes usam uma lata fictícia (`scripts/lata-ficticia.mjs`).
- Trocar uma foto cria outro arquivo. A antiga continua no repositório privado até você apagá-la lá.

## Usar sem conta

O GitHub é opcional. Sem ele, tudo fica no IndexedDB do aparelho, então faça cópias em Ajustes → Fazer cópia: um arquivo com registros, sabores e fotos, sem o token. "Restaurar cópia" confere o arquivo inteiro antes de gravar e usa a mesma fusão da sincronização: repetir não duplica, e o que foi excluído continua excluído.

## Bolão dos amigos

Opcional. Cada participante dá um palpite do próprio total de 2027 até 31/01. Ganha quem terminar mais perto sem passar. Durante o ano o placar fica em ordem alfabética: ordenar por proximidade premiaria quem bebe mais.

O placar fica em um servidor pequeno (`servidor/`: Cloudflare Workers e D1).

- **O que sai do aparelho:** apelido, palpite, número de latas e copos, mililitros e o horário do envio. Horários de consumo, sabores, preços e notas nunca saem.
- O app envia sempre o total atual, calculado dos registros reais. Reenviar não soma duas vezes, e testes não contam.
- O código do convite fica depois do `#` no link, que o navegador não envia a servidores. No Cloudflare ele é um segredo. **Quem tem o link consegue entrar**, então mande só para o grupo. O primeiro a entrar administra e pode remover pessoas.
- Cada aparelho tem uma chave própria; o servidor guarda só o SHA-256 dela. Palpites alheios só saem do servidor depois do prazo.
- "Sair do bolão" apaga a linha do participante. O D1 mantém cópias de recuperação por até 7 dias no plano gratuito.
- Os números são declarados por cada um. O bolão confia nos amigos.

Publicar o servidor, com o Wrangler já conectado à conta:

```sh
npx wrangler d1 create geladeira-27-bolao     # copie o database_id para servidor/wrangler.jsonc
npx wrangler d1 migrations apply geladeira-27-bolao --remote --config servidor/wrangler.jsonc
npx wrangler secret put CONVITE --config servidor/wrangler.jsonc
npx wrangler deploy --config servidor/wrangler.jsonc
```

Depois, crie no GitHub a variável de Actions `URL_BOLAO` com o endereço do Worker, sem barra no fim. Sem essa variável o app é publicado sem o bolão.

## Segurança

- O token é digitado no app e fica somente no IndexedDB daquele aparelho. Não entra em exportações, URLs nem logs.
- O app aceita apenas fine-grained tokens, recusa repositório público e testa leitura e escrita antes de salvar.
- A CSP só permite scripts deste site e conexões com `api.github.com` e, se configurado, com o servidor do bolão.
- Banco, caches e preferências usam o prefixo `geladeira27`, e o service worker só atua em `/geladeira-27/`.

### Risco residual

Guardar um token no navegador nunca é totalmente seguro.

- **Mesma origem:** qualquer app publicado em `<conta>.github.io` pode ler o IndexedDB deste. Prefixos evitam colisões, não acesso. Uma falha em outro app do domínio expõe este token.
- **Aparelho:** quem desbloqueia o aparelho, ou uma extensão maliciosa do navegador, pode chegar ao token.
- **CSP por meta tag:** o GitHub Pages não permite cabeçalhos próprios, então `frame-ancestors` não pode ser aplicado.

O que limita o dano: o token alcança um único repositório, só o conteúdo dele, e tem validade. O histórico do Git permite recuperar os dados. Se desconfiar de algo, revogue o token no GitHub. Um domínio próprio para este app eliminaria o risco da origem compartilhada.

O GitHub não expõe a validade do token ao navegador, por isso o app pede a data.

## Créditos

Veja [CREDITOS.md](CREDITOS.md).

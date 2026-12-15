# Snappy — Downloader para Instagram

Extensão para Chrome (Manifest V3) com botões discretos no estilo do próprio Instagram para baixar fotos, vídeos, carrosséis, Reels e stories — sem conta, sem paywall e sem servidor.

## Funcionalidades

- **Feed:** cada post recebe dois botões em overlay, sem alterar o layout do Instagram:
  - **Canto superior da mídia:** baixa somente a foto/vídeo que está aparecendo no carrossel (no carrossel, respeita o slide atual e o recorte da imagem).
  - **Ao lado de Salvar/Save:** mesmo tamanho e cor dos ícones nativos; baixa todas as mídias do post/carrossel.
- **Grade do perfil (sem abrir o post):** ao passar o mouse na miniatura, aparece um botão discreto no canto superior direito. Se for carrossel, baixa todas as mídias; se for foto/vídeo único, baixa só ele.
- **Foto/vídeo/Reel aberto (modal ou página `/p/...`):**
  - **Canto superior da mídia:** botão discreto que baixa somente a mídia atual do carrossel.
  - **Ao lado de Salvar/Save:** botão no estilo nativo que baixa o carrossel/post inteiro.
  - Funciona também depois de dar **F5** na página do post.
- **Stories e destaques:** botão de download ao lado do pause/reproduzir, no mesmo estilo branco/discreto dos controles do player; baixa a mídia que está na tela.
- **Configurações:** o ícone pequeno **Snappy** no canto inferior direito (e o popup da extensão) abre apenas as configurações. Tudo é salvo imediatamente e aplicado no próximo download.
- **Arquivos organizados:** pasta personalizada, separação opcional por usuário, mês e tipo, e template de nome com variáveis. Reels, fotos, carrosséis e stories seguem o mesmo padrão configurado.
- **100% local:** os downloads usam a API `chrome.downloads` e a sua sessão já aberta do Instagram. Não há conta, servidor, telemetria ou limite de uso.

> Projeto independente, sem vínculo com Instagram/Meta ou com a ExtMax. Implementação clean-room; nenhum código de terceiros foi extraído ou copiado.

## Instalação

1. Abra `chrome://extensions`.
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione esta pasta (`snappy`, onde está o `manifest.json`).
4. Fixe o ícone **Snappy** na barra de extensões.
5. Abra `https://www.instagram.com`, faça login e **recarregue a aba (F5)** se ela já estava aberta.

> Depois de atualizar o código da extensão, clique em **Recarregar** no `chrome://extensions` e dê **F5** nas abas do Instagram que já estavam abertas — abas antigas continuam rodando o content script anterior até serem recarregadas.

## Como usar

### Feed
- **Baixar só a mídia atual:** clique no botão redondo no canto superior direito da foto/vídeo. Em carrosséis, ele acompanha o slide visível e baixa apenas aquele item.
- **Baixar o post/carrossel inteiro:** clique no ícone de download ao lado de **Salvar/Save**, com o mesmo tamanho e cor dos ícones do Instagram.

### Grade do perfil
Passe o mouse sobre uma miniatura da grade (ou posts salvos) e clique no botão discreto no canto superior direito. Carrosséis são baixados completos; posts de mídia única baixam um arquivo.

### Foto, vídeo ou Reel aberto
Ao abrir um post (modal ou página `/p/...` ou `/reel/...`):
- O botão no **canto superior da mídia** baixa apenas a foto/vídeo atual do carrossel.
- O botão ao lado de **Salvar/Save** baixa todas as mídias do post/carrossel.

### Stories e destaques
Abra um story ou destaque: o botão de download aparece ao lado do pause/reproduzir e baixa a mídia exibida naquele momento.

### Configurações
Clique no ícone pequeno **Snappy** no canto inferior direito da página do Instagram ou no ícone da extensão. As opções disponíveis são:

| Configuração | Descrição |
| --- | --- |
| **Pasta raiz (dentro de Downloads)** | Pasta base dos arquivos. Aceita subpastas, ex.: `Backup/IG`. |
| **Separar por usuário** | Adiciona uma pasta com o `@username` do autor. |
| **Separar por data (AAAA-MM)** | Adiciona uma pasta `AAAA-MM` baseada na data de publicação. |
| **Separar por tipo (fotos/vídeos)** | Adiciona `fotos/` ou `videos/`. |
| **Nome do arquivo** | Template do nome, sem ou com `{ext}`. Padrão: `{shortcode}_{index}`. |
| **Mostrar botões de download** | Liga/desliga os botões da grade, do feed e do post aberto. O botão do story continua disponível. |

Variáveis do template:

| Variável | Valor |
| --- | --- |
| `{shortcode}` | Código do post/Reel (ex.: `DPKRZRakcpB`) |
| `{username}` | Usuário do autor (ou `sem_usuario` quando indisponível) |
| `{index}` | Número do item no carrossel (começa em `1`) |
| `{type}` | `foto` ou `video` |
| `{date}` | Data de publicação (`AAAA-MM-DD`) |
| `{time}` | Hora de publicação (`HHMMSS`) |
| `{ext}` | Extensão do arquivo (`jpg`, `mp4`, etc.) |

Exemplo com pasta `Backup/IG`, separação por usuário/data/tipo e template `{username}_{shortcode}_{date}_{index}`:

```
Downloads/Backup/IG/alice/2023-11/fotos/alice_POST_00001_2023-11-14_1.jpg
Downloads/Backup/IG/reeluser/custom_reeluser_DPKRZRakcpB_1.mp4
```

Regras de salvamento:
- Os arquivos vão para a pasta de downloads configurada no Chrome; a extensão não escolhe pastas fora de Downloads.
- As configurações são salvas imediatamente a cada alteração e relidas antes de cada download.
- Se já existir um arquivo com o mesmo nome, o Chrome adiciona `(1)`, `(2)`, etc. (`uniquify`).
- O toast de confirmação mostra o caminho/nome salvo.

## Solução de problemas

- **Botões não aparecem em uma aba:** recarregue a extensão em `chrome://extensions` e dê **F5** na aba do Instagram.
- **Download individual falhou:** aguarde alguns minutos (o Instagram pode limitar requisições temporariamente) e tente novamente. Abrir o post normalmente uma vez ajuda a extensão a capturar os dados atuais.
- **O nome do arquivo não mudou:** confira se a alteração foi feita na aba certa e recarregue a página; o toast mostra o caminho real salvo. Em abas abertas antes de uma atualização da extensão, o script antigo continua ativo até o F5.
- **Vídeo de story não baixa:** alguns stories usam `blob:`/proteções do player e não são acessíveis; tente novamente em outro story.
- **Username ausente:** quando a consulta interna do Instagram não responde e a extensão usa o fallback por HTML/embed, o username pode não estar disponível; os arquivos vão para `sem_usuario/`.

## Privacidade e uso responsável

- A extensão não envia dados para nenhum servidor externo; tudo roda no seu navegador.
- Ela usa apenas a sessão do Instagram já aberta no Chrome. Conteúdo privado ou de contas sem acesso continua inacessível.
- Baixe somente conteúdo que você tem direito de salvar (seus posts, conteúdo autorizado etc.). Respeite direitos autorais, privacidade e os Termos de Uso do Instagram.

## Estrutura do projeto

```
manifest.json              Manifesto MV3 (permissões: downloads e storage)
src/background.js          Service worker: único responsável por chrome.downloads
src/sniffer.js             MAIN world: observa respostas JSON (GraphQL/API) e descobre doc_ids atuais
src/parser.js              Parser/normalizador de mídias (mundo isolado)
src/parser-main.js         Cópia idêntica de parser.js para o MAIN world
src/content.js             Lógica da página: detecção de contexto, resolução de posts, downloads,
                           botões overlay (grade/feed/foto/canto), botão do story e painel de configurações
src/content.css            Estilo do único botão injetado no DOM do Instagram (ao lado do pause nos stories)
src/utils.js               Configurações, sanitização de caminhos, template de nomes e utilitários
src/popup.html/.css/.js    Popup somente com configurações
icons/                     Ícones 16/32/48/128
tests/parser.test.js       Testes unitários
```

### Notas de desenvolvimento

- **`src/parser-main.js` precisa ser uma cópia idêntica de `src/parser.js`.** O Chrome ignora um arquivo listado em duas entradas de `content_scripts` (mundos diferentes); por isso o MAIN world usa um caminho separado. O teste unitário verifica que os dois continuam iguais.
- A maior parte dos botões fica em uma camada **Shadow DOM** própria da extensão (posicionada via `position: fixed`), sem inserir elementos no layout do Instagram. Apenas o botão do story é inserido no DOM da página, ao lado do pause/reproduzir.
- O identificador interno de consulta do Instagram (`doc_id`) muda com o tempo; a extensão aprende o valor atual observando as requisições da própria página e guarda uma lista de fallback.

## Testes

```powershell
node tests/parser.test.js
# ou
npm test
```

Os testes cobrem extração de posts nos formatos novos e antigos (foto, vídeo, carrossel misto, itens “finos” de grade), stories, HTML/embed, sanitização de nomes/pastas, organização de diretórios e template de arquivos.

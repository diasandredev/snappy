# Snappy — Downloader para Instagram

Extensão para Chrome que baixa fotos, vídeos, carrosséis, Reels e stories direto no Instagram, sem conta, sem limite e sem servidor.

## Instalação

1. Abra `chrome://extensions`.
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha esta pasta.
4. Fixe o ícone **Snappy** na barra do Chrome.
5. Abra o Instagram e faça login.

Se a extensão já estava aberta antes de instalar ou atualizar, recarregue a extensão em `chrome://extensions` e dê **F5** na aba do Instagram.

## Como usar

- **Feed:** cada post tem um botão no canto da foto (baixa só a mídia atual) e outro ao lado de **Salvar** (baixa o post/carrossel inteiro).
- **Perfil:** passe o mouse sobre uma foto da grade e clique no botão no canto superior. Carrossel baixa tudo; foto única baixa só ela.
- **Foto ou Reel aberto:** use o botão no canto da mídia para baixar só a atual, ou o botão ao lado de **Salvar** para baixar tudo.
- **Stories:** clique no botão ao lado do pause/reproduzir para baixar o story que está na tela.

## Configurações

Clique no ícone pequeno **Snappy** no canto inferior direito da página (ou no ícone da extensão) para abrir as configurações:

- **Pasta raiz:** pasta dentro de Downloads (padrão: `Instagram`).
- **Separar por usuário / data / tipo:** organiza os arquivos em subpastas.
- **Nome do arquivo:** padrão `{shortcode}_{index}`. Variáveis: `{shortcode}`, `{username}`, `{index}`, `{type}`, `{date}`, `{time}`, `{ext}`.
- **Mostrar botões de download:** liga/desliga os botões da grade, do feed e do post.

Exemplo de arquivo salvo:

```
Downloads/Instagram/alice/POST_abc123_1.jpg
```

As configurações são salvas na hora e valem para o próximo download. Se já existir um arquivo com o mesmo nome, o Chrome adiciona `(1)`, `(2)`, etc.

## Observações

- Tudo é processado no seu navegador, usando a sessão já logada do Instagram.
- Baixe somente conteúdo que você tem direito de salvar.
- Projeto independente, sem vínculo com o Instagram/Meta.
- Testes: `node tests/parser.test.js` (ou `npm test`).

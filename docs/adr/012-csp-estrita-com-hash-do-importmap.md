# ADR 012: CSP estrita, com o importmap liberado pelo hash

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-26 |
| **Onde** | `server/app.js` (`cabecalhosDeSeguranca`, `hashesInline`) |

## Contexto

O servidor mandava só `nosniff` e `referrer-policy`. Sem CSP, um script injetado na página rodaria com a sessão de quem
está logado. O front não tem build (ADR 002): o Three.js vem do jsdelivr por um importmap, que é um `<script>` inline no
`index.html`, e o login usa o Google Identity Services.

## Decisão

Uma CSP sem `'unsafe-inline'` para scripts. Ela libera o próprio site, o jsdelivr, o cliente de login do Google e o
importmap pelo hash SHA-256. O hash é calculado na subida do servidor, a partir do `index.html` (com as quebras de linha
normalizadas para LF, como o navegador faz). Junto vêm `X-Frame-Options: DENY`, `frame-ancestors 'none'`,
`Permissions-Policy` (sem câmera, microfone, localização e pagamento), COOP `same-origin-allow-popups` (o popup do
Google precisa falar com a janela que o abriu) e HSTS quando `URL_PUBLICA` é https. Estilos inline continuam permitidos,
porque o HTML usa `style=` e isso não executa código.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| `'unsafe-inline'` em `script-src` | A CSP deixaria de proteger contra script injetado |
| Hash fixo escrito no código | Quebra a página na primeira mudança do importmap |
| Mover o importmap para um arquivo | O navegador só aceita importmap inline |

## Consequências

- Script injetado não roda, e o site não pode ser embutido em outro.
- Um `<script>` inline novo no `index.html` entra no hash sozinho. Em outra página, ele é bloqueado até a CSP mudar.
- `onerror=` e outros atributos de evento inline deixam de funcionar (a foto da conta foi ajustada por isso).

## Revisitar quando

O front ganhar etapa de build (o importmap some), ou entrar um serviço de fora que precise carregar script.

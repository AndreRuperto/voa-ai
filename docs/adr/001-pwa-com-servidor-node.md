# ADR 001: PWA com servidor Node, em vez de app nativo ou bot

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-13 |
| **Onde** | `public/` (PWA, `sw.js`, manifesto), `server/` |

## Contexto

A v1 precisa avisar no celular de quem está esperando alguém chegar. A v2 vai ser um globo 3D com Three.js. As
duas versões precisam caber numa base de código só, mantida por uma pessoa.

## Decisão

PWA servida por um servidor Node. Os avisos usam Web Push, e o 3D roda no navegador.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| App nativo (React Native/Flutter) | Lojas, revisão, duas plataformas, e o 3D dá mais trabalho. O push no iOS seria mais confiável |
| Bot de WhatsApp | API da Meta paga, aprovação de templates, e não tem como chegar no 3D |
| Bot de Telegram | Grátis e simples, mas pouco usado no Brasil por esse público, e também não chega no 3D |

## Consequências

- Não depende de loja, o push é gratuito e o Three.js entra direto.
- No iPhone, o push só funciona com a PWA instalada na tela inicial, então o app precisa ensinar a pessoa a instalar.
- Um canal extra (Telegram, e-mail) pode entrar depois como opção de entrega, sem mudar a base.

## Revisitar quando

Muita gente de iPhone deixar de receber os avisos por não instalar a PWA, ou aparecer uma função que só um app nativo
consegue fazer.

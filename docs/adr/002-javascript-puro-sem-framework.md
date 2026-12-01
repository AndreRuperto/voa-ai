# ADR 002: JavaScript puro, sem TypeScript e sem framework no front

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-13 |
| **Onde** | `public/*.js`, `server/*.js` |

## Contexto

O escrithorius-3d, de onde vem o globo, usa JavaScript com Three.js. O RepoPrint usa TypeScript. Era preciso escolher
uma linguagem só para o front e o servidor, e decidir se o front teria framework.

## Decisão

JavaScript (ES modules) no front e no servidor, com JSDoc nos pontos críticos. O front não usa React nem Vue.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| TypeScript em tudo | Exige etapa de build e não ajuda a reaproveitar o código do escrithorius |
| React ou Vue no front | Mais ferramentas, e o Three.js teria de passar por um adaptador |

## Consequências

- Não há etapa de build: o servidor serve `public/` como está, e o Three.js vem do jsdelivr pelo importmap.
- O código do escrithorius pode ser reaproveitado sem adaptação.
- A checagem de tipos fica a cargo do JSDoc. Migrar para TypeScript continua possível arquivo a arquivo
  (`// @ts-check` com JSDoc).

## Revisitar quando

Aparecerem erros de tipo que chegam em produção, ou o front crescer a ponto de o estado das telas ficar difícil de seguir
sem um framework.

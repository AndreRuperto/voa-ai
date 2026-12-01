# ADR 010: Só convidados e admins geram consulta paga na AeroAPI

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-26 |
| **Onde** | `server/aeroapi.js` (`criarPermissaoPaga`), `server/inscricoes.js`, `.env.example`, `test/convidados.test.js` |

## Contexto

A revisão de segurança de 26/11 achou dois problemas. Primeiro, qualquer visitante anônimo podia buscar voos e
acompanhá-los, e cada busca ou inscrição gera consulta paga. Os limites por IP e por aparelho freiam uma pessoa, mas não
impedem alguém de esgotar o orçamento do mês trocando de IP. Segundo, o plano Personal da AeroAPI é de uso pessoal, e um
site aberto a qualquer um não combina com ele.

## Decisão

Quando `AEROAPI_CONVIDADOS` está definida (lista de e-mails, mesmo vazia), só geram consulta paga as contas dessa lista
e as de `ADMIN_EMAILS`. O agendador e as ações de admin continuam. Anônimos e contas de fora veem o que já está no
cache e recebem 403 `so_convidados`, com uma mensagem que explica isso. Acompanhar um voo também exige a permissão,
porque faz o agendador consultar o voo até ele pousar. Apagar alerta continua liberado, porque é de graça. Sem a
variável, todos podem (desenvolvimento e testes).

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Só apertar os limites por IP e por aparelho | Trocar de IP ou de aparelho continua gastando o orçamento |
| CAPTCHA na busca | Atrito para todo mundo, e não resolve o uso pessoal do plano |
| Login obrigatório para qualquer conta Google | Qualquer pessoa cria uma conta; o gasto continua aberto |

## Consequências

- O gasto do mês fica nas mãos de quem foi convidado. O teto duro de gasto continua valendo por cima.
- Quem recebe um link de voo continua vendo o voo sem conta, pelo cache.
- Convidar alguém é editar a variável no Railway e reiniciar o serviço.

## Revisitar quando

A conta passar para um plano que permita uso aberto, ou o app ganhar cobrança própria.

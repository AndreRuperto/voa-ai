# ADR 006: Conta Google opcional

| | |
|---|---|
| **Status** | Aceita. A permissão de gerar consulta paga mudou com a [ADR 010](010-so-convidados-geram-consulta-paga.md) |
| **Data** | 2026-11-14 |
| **Onde** | `server/contas.js`, tabelas `USUARIO`, `SESSAO`, `APARELHO`; [docs/12](../12-contas-admin-rotas.md) |

## Contexto

A v1 foi pensada sem cadastro, para não criar atrito. Depois apareceram três necessidades: ver os voos em mais de um
aparelho, dar limites maiores a quem se identifica e proteger um painel de admin.

## Decisão

Login com Google, **opcional**, pelo Google Identity Services, com o ID token validado no servidor. Abrir um link
compartilhado continua sem login. O admin exige Google e um e-mail da lista `ADMIN_EMAILS`.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Continuar sem conta | Não resolve vários aparelhos nem protege o admin |
| Login obrigatório | Atrito para quem só quer abrir o link de um voo |
| E-mail e senha próprios | Guardar senha e fazer recuperação de conta, sem ganho para o público do app |

## Consequências

- Entram as tabelas `USUARIO`, `SESSAO` e `APARELHO`. O limite passa a ser 5 voos por aparelho sem conta e 15 por conta.
- O app passa a guardar e-mail e nome de quem entra, e "Minha conta" precisa permitir apagar tudo.

## Revisitar quando

O app sair do círculo de família e amigos, ou for preciso entrar sem conta Google.

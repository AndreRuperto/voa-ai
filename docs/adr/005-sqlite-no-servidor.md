# ADR 005: SQLite no servidor

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-13 |
| **Onde** | `server/db.js`, volume do Railway (`DB_CAMINHO`) |

## Contexto

A v1 guarda voos, inscrições, contas e custos para um público pequeno (família e amigos), num servidor só.

## Decisão

SQLite num volume persistente do Railway. A decisão original citava o `better-sqlite3`; o código usa o `node:sqlite`,
que já vem com o Node e dispensa dependência nativa.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Postgres no Railway | Mais um serviço para pagar e manter, sem ganho com uma instância só |

## Consequências

- Nenhuma infraestrutura extra, e os testes abrem um banco em memória.
- O servidor fica limitado a uma instância.

## Revisitar quando

For preciso mais de uma instância do servidor, ou o volume do Railway virar gargalo. Aí, migrar para Postgres.

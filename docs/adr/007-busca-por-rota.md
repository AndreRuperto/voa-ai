# ADR 007: Busca por rota serve para achar um voo, não para assinar a rota

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-14 |
| **Onde** | `server/aeroapi.js`, `server/lugares.js`; [docs/12](../12-contas-admin-rotas.md) |

## Contexto

Pediram para acompanhar voos "de país para país". A AeroAPI só busca entre dois aeroportos
(`/airports/{id}/flights/to/{dest_id}`, US$ 0,050 por conjunto de resultados). Assinar todos os voos de uma rota custaria
US$ 0,10 por voo, dezenas de voos por dia.

## Decisão

A busca por rota serve para **achar e escolher um voo**. O país é um filtro da interface para escolher os aeroportos.
Cada busca usa no máximo 3 pares de aeroportos, com cache de 30 min por par e dia, limite diário por pessoa e um
interruptor no admin.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Assinar a rota inteira | Dezenas de dólares por dia numa rota movimentada |
| Buscar todos os pares entre dois países | O custo cresce com o produto do número de aeroportos de cada lado |

## Consequências

- Uma busca típica custa US$ 0,05.
- A lista de países e aeroportos fica no banco do app.
- Seguir uma rota inteira fica fora do escopo.

## Revisitar quando

Houver plano pago da AeroAPI e gente pedindo para seguir uma rota inteira.

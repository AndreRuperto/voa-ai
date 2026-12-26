# Medições

Os números de custo citados nos docs saem de [`scripts/medir-custo.js`](../../scripts/medir-custo.js). Cada rodada
grava aqui o JSON bruto, com data, commit, método e a linha do tempo de cada consulta. Para atualizar um número, rodar
o script de novo e citar o arquivo novo.

```bash
node scripts/medir-custo.js
```

## Método

Simulação minuto a minuto do laço do agendador no plano sem alertas ([ADR 009](../adr/009-plano-personal-agendador-consulta-o-voo.md)):
marcos de 3 h, 1 h e 15 min antes da saída, consulta por fase com `intervaloDeConsulta` (importada do código, não
copiada) e rede de segurança. Cada consulta traz o estado do voo naquele minuto. Não chama a AeroAPI nem lê o banco.
Ninguém abre a página do voo, que só reduziria as consultas do agendador. É um modelo do código, não o gasto real:
o gasto real está no painel de admin (`CHAMADA_API`).

## Custo por voo ([26/12/2026](2026-12-26-custo-por-voo.json); antes, [01/12/2026](2026-12-01-custo-por-voo.json))

A US$ 0,005 por consulta (`/flights/{id}`), inscrição 4 h antes da saída, 15 min de taxi e 10 min até o portão.

| Cenário | Consultas | Custo (US$) | Voos no crédito de US$ 5 |
|---|---|---|---|
| voo de 2 h no horário | 14 | 0,070 | 71 |
| voo de 12 h no horário | 28 | 0,140 | 35 |
| voo de 2 h com 3 h de atraso | 14 | 0,070 | 71 |
| voo de 40 min com 2 h de taxi sem novo horário | 23 | 0,115 | 43 |
| voo de 2 h, inscrição com o avião no ar | 7 | 0,035 | 142 |
| voo de 2 h no horário, modo econômico | 13 | 0,065 | 76 |
| voo de 2 h cancelado 2 h antes | 3 | 0,015 | 333 |

A ADR 009 estimava "umas 25" consultas no voo de 12 h; a medição deu 28 (o cruzeiro consulta a cada 45 min).

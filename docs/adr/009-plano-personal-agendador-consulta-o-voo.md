# ADR 009: No plano Personal, o agendador consulta o voo

| | |
|---|---|
| **Status** | Aceita. Substitui a [ADR 003](003-alertas-por-webhook.md) no plano Personal |
| **Data** | 2026-11-19 |
| **Onde** | `server/aeroapi.js`, `server/agendador.js`, `server/alertas.js`, `test/sem-alertas.test.js` |

## Contexto

Com a chave ativa, a AeroAPI recusou `POST /alerts`, `GET /alerts` e `/flights/{ident}/canonical` com 401 e a mensagem
"Alerts and Historical data are only available on Standard and Premium tiers". O plano Personal não tem alertas, então a
ADR 003 não vale nele. `/flights/{ident}`, `/flights/{id}` e `/airports/{id}/flights/to/{dest}` respondem normalmente.

## Decisão

O cliente descobre o plano na primeira recusa (`aeroapi_plano`) e para de tentar alertas e `/canonical` até o servidor
reiniciar. `AEROAPI_ALERTAS=0` força esse modo, e `AEROAPI_ALERTAS=1` ignora a descoberta. Sem `/canonical`, a busca usa
o número como veio: `/flights/TP103` acha o TAP103. Sem alerta, a inscrição funciona com `alert_id` vazio, e o agendador
consulta o voo conforme a fase (`intervaloDeConsulta`):

| Fase | Intervalo |
|---|---|
| Mais de 20 min antes da saída | só nos marcos de 3 h, 1 h e 15 min |
| Da saída −20 min até +1 h, sem decolar | 10 min |
| Taxiando, até 4 h depois da decolagem estimada (desligado no modo econômico) | 10 min |
| Atraso longo sem decolar (até 12 h) | 30 min |
| Voando, até 40 min antes do pouso | 45 min |
| Perto do pouso (até 2 h depois do previsto) | 10 min |
| Pousou, esperando o portão (até 90 min; desligado no modo econômico) | 10 min |
| Chegou ao portão ou cancelado | para |

Qualquer atualização do voo conta, inclusive a de quem abre a página dele, então o app nunca paga duas consultas
seguidas. Os avisos olham o **estado**, não a diferença entre duas consultas. Decolou, pousou, chegou ao portão,
cancelado e desviado saem uma vez cada (com a mesma chave da rede de segurança), e só para eventos depois da primeira
inscrição.

**Ajustes de 26/12/2026**, depois do teste com o G3 1010 (mais de 1 h taxiando, com a estimativa parada no horário previsto):

- taxiando, a consulta segue a cada 10 min;
- estimativa vencida há 15 min conta como atraso (`semNovoHorario`, em `server/voos.js`), medida no instante do último dado.
  O aviso só se repete quando o atraso cresce 30 min;
- "está chegando" sai do agendador 40 min antes do pouso. Se, ao avisar a decolagem, faltam até 60 min para o pouso, o
  "decolou" já diz em quanto tempo pousa e o "chegando" não sai.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Passar para o plano Standard | Mensalidade fixa, sem uso que pague por ela |
| Consultar o voo a cada minuto | De US$ 3 a US$ 6 por voo (ADR 003) |
| Consultar só quando alguém abre a página | Quem não está olhando não recebe o aviso |

## Consequências

- O aviso pode chegar até cerca de 10 min depois do evento, contra segundos no webhook.
- O custo é parecido com o dos alertas: 14 consultas (US$ 0,07) num voo de 2 h e 28 (US$ 0,14) num de 12 h, contra
  cerca de US$ 0,08 em alertas. Só com as consultas do agendador, o crédito de US$ 5/mês cobre 71 voos de 2 h; as
  buscas de quem procura o voo ficam à parte. Números de `scripts/medir-custo.js`
  ([medição de 01/12](../measurements/README.md)); a estimativa original para 12 h era de 25 consultas.
- O Personal permite 10 consultas por minuto; o cliente espera e tenta de novo quando recebe 429.
- As recusas 401 e 403 aparecem no painel, com custo zero.

## Revisitar quando

A conta passar para o Standard. Aí basta reiniciar o servidor: os alertas voltam a ser criados sem mudar o código.

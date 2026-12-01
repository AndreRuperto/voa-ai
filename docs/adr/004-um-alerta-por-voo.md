# ADR 004: Um alerta por voo, compartilhado entre os inscritos

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-13 |
| **Onde** | tabela `VOO` (`alert_id`), `server/alertas.js`, `server/inscricoes.js` |

## Contexto

Várias pessoas podem esperar o mesmo voo. Um alerta por pessoa faria o custo crescer com o número de inscritos, sem
nenhuma informação a mais.

## Decisão

A tabela `VOO` guarda o `alert_id`. Uma inscrição nova num `fa_flight_id` que já tem alerta reutiliza o alerta existente.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Um alerta por inscrição | Paga o mesmo aviso uma vez por pessoa |

## Consequências

- O custo de um voo não depende de quantas pessoas o acompanham.
- O alerta só é apagado quando sai o último inscrito ou quando o voo termina.
- No plano sem alertas (ADR 009) vale a mesma ideia: o agendador consulta cada voo uma vez, para todos os inscritos.

## Revisitar quando

A AeroAPI passar a cobrar por destinatário, ou cada pessoa precisar de eventos diferentes no mesmo voo.

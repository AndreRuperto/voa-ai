# ADR 003: Alertas da AeroAPI por webhook, em vez de consultar o voo a cada minuto

| | |
|---|---|
| **Status** | Aceita nos planos Standard e Premium. No plano Personal, substituída pela [ADR 009](009-plano-personal-agendador-consulta-o-voo.md) |
| **Data** | 2026-11-13 |
| **Onde** | `server/alertas.js`, `server/webhook.js` |

## Contexto

Consultar o status a cada minuto custaria de US$ 3 a US$ 6 por voo. Cada alerta entregue pela AeroAPI custa US$ 0,020.

## Decisão

Usar os alertas da AeroAPI (`POST /alerts`), entregues por webhook. Consultas avulsas ficam só para momentos pontuais:
3 checagens antes da decolagem e 1 de segurança depois da chegada prevista.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Consultar o voo a cada minuto | De US$ 3 a US$ 6 por voo, umas 40 vezes o custo dos alertas |
| Consultar só quando alguém abre a página | Quem não está olhando não recebe o aviso, e o objetivo do app é avisar |

## Consequências

- O custo fica em cerca de US$ 0,10 por voo.
- O servidor precisa de URL pública com HTTPS (Railway).
- A AeroAPI não assina os callbacks, então o webhook leva um segredo na URL. Desde 26/11, o webhook também só aceita
  aviso de um alerta que o próprio servidor criou.

## Revisitar quando

O plano da AeroAPI mudar. No Personal, que não tem alertas, isso já aconteceu (ADR 009).

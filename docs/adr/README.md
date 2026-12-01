# Decisões de arquitetura (ADRs)

Cada arquivo registra uma decisão: o contexto, o que foi decidido, as alternativas descartadas e o que muda por causa
dela. Uma decisão não é apagada quando muda: ganha o status **Substituída** e aponta para a que veio depois.

| # | Decisão | Status |
|---|---|---|
| [001](001-pwa-com-servidor-node.md) | PWA com servidor Node, em vez de app nativo ou bot | Aceita |
| [002](002-javascript-puro-sem-framework.md) | JavaScript puro, sem TypeScript e sem framework no front | Aceita |
| [003](003-alertas-por-webhook.md) | Alertas da AeroAPI por webhook | Substituída pela 009 no plano Personal |
| [004](004-um-alerta-por-voo.md) | Um alerta por voo, compartilhado entre os inscritos | Aceita |
| [005](005-sqlite-no-servidor.md) | SQLite no servidor | Aceita |
| [006](006-conta-google-opcional.md) | Conta Google opcional | Aceita |
| [007](007-busca-por-rota.md) | Busca por rota serve para achar um voo, não para assinar a rota | Aceita |
| [008](008-viagem-com-conexao-deduzida.md) | Viagem com conexão deduzida dos voos acompanhados | Aceita |
| [009](009-plano-personal-agendador-consulta-o-voo.md) | No plano Personal, o agendador consulta o voo | Aceita |
| [010](010-so-convidados-geram-consulta-paga.md) | Só convidados e admins geram consulta paga na AeroAPI | Aceita |
| [011](011-ip-do-limite-pelo-proxy-do-railway.md) | O IP do limite vem do último X-Forwarded-For, e IPv6 conta por /64 | Aceita |
| [012](012-csp-estrita-com-hash-do-importmap.md) | CSP estrita, com o importmap liberado pelo hash | Aceita |

As ADRs 001 a 009 vieram de `docs/07-decisoes.md` (13 a 19/11/2026), agora com as alternativas e o "revisitar quando".
As 010 a 012 registram decisões da revisão de segurança de 26/11/2026 que já estavam no código. Modelo para uma nova:
[000-modelo.md](000-modelo.md).

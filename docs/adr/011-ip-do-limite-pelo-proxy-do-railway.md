# ADR 011: O IP do limite vem do último X-Forwarded-For, e IPv6 conta por /64

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-26 |
| **Onde** | `server/limiteip.js` (`ipDoPedido`, `chaveDeIp`) |

## Contexto

O limite por IP (40 consultas a cada 10 min, 20 logins a cada 10 min, 240 pedidos por minuto na API) lia o `X-Real-IP`,
supondo que o proxy do Railway sempre o sobrescreve. Não há garantia disso, e um cliente que manda o próprio `X-Real-IP`
trocaria de "IP" a cada pedido. A revisão de 26/11 também mostrou que um endereço IPv6 sozinho não identifica ninguém:
quem tem um /64 tem endereços à vontade.

## Decisão

- No Railway, o IP é o **último** item do `X-Forwarded-For`, que é o que o proxy dele acrescenta. Os itens anteriores, o
  cliente pode inventar.
- Fora do Railway, o servidor só confia num cabeçalho se `CABECALHO_IP` disser qual; senão, usa o IP da conexão.
- IPv6 é contado pelo prefixo /64. Um IPv4 mapeado em IPv6 (`::ffff:1.2.3.4`) vira o IPv4.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Primeiro item do `X-Forwarded-For` | É o que o cliente manda; dá para forjar |
| `X-Real-IP` | Depende de o proxy sobrescrever, o que não é garantido |
| IPv6 pelo endereço inteiro | Cada pedido pode vir de um endereço novo do mesmo /64 |

## Consequências

- Forjar o cabeçalho não escapa mais do limite.
- Todas as pessoas atrás do mesmo /64 dividem o limite. Para o público do app isso não pesa.
- Se o Railway mudar a forma como monta o `X-Forwarded-For`, o limite passa a contar o IP errado.

## Revisitar quando

O app sair do Railway ou ganhar outro proxy na frente (CDN), o que muda qual item do cabeçalho é confiável.

# Próximos passos

## 29/12/2026: demonstração para recrutador (branch `feat/demonstracao`, sem merge)

- Feito: botão "Ver um voo de exemplo" no início e link `/#demo`. Voo inventado (`public/demo.js`) na tela do voo de
  verdade, 7 etapas em 1 min, com pausar, próxima etapa e recomeçar. Sem API, sem cookie e sem gravar.
- Os textos dos avisos agora moram em `public/mensagens.js`; `server/mensagens.js` só repassa.
- Testes: `node --test test/demo.test.js` e `npx playwright test demo`.
- [ ] Publicar só depois do voo real do André (30/12, 16h55): o merge na `main` publica sozinho
- [ ] Ver a demonstração num celular de verdade

## 29/12/2026: avisos confiáveis (PR 13, no ar desde 29/12 às 8h25)

- Feito: fila de entrega dos pushes com reenvio (`server/entregas.js`, migração 4), limite de 10 s na AeroAPI e no push,
  `/saude` com a última rodada do agendador, reserva de 20% do teto duro para o agendador, "ainda é cedo" na busca e o
  fim do "Indo para o portão" eterno.
- Causa do G3 1010 (26/12): a FlightAware marcou "Arrived" e nunca mandou `actual_in`. Conferido no banco de produção.
- Testes: `npm test` e `npx playwright test busca-cedo`.
- [ ] Conferir os avisos no voo real do André (30/12, 16h55)
- [ ] Ver um reenvio real chegar no celular (só testado com o serviço de push simulado)
- [x] A busca por rota e "Tem conexão em…?" dizem "Ainda é cedo" (31/12, branch `fix/pendencias-avisos-e-busca`)
- [x] Os avisos de gasto aos admins usam a fila de reenvio, até 6 h e sem passar da virada do mês (31/12, mesma branch)

## 27/12/2026: pendências da revisão de código de 18/12

Conferidas lendo a branch principal em 27/12, sem rodar testes. As de impacto baixo não entram aqui.

- [ ] CI não roda os testes e2e (`.github/workflows/testes.yml:22`). O workflow roda só npm test, sem os e2e. Esforço pequeno.
- [x] Service worker usa a tag do servidor; sem ela, a url (31/12, branch `fix/pendencias-avisos-e-busca`)
- [ ] Ver num celular os avisos de um voo com tags próprias: "decolou" e "pousou" agora ficam os dois na barra

## 26/12 — Globo em tela cheia no celular e instalação (PR 7, no ar desde 11:17)
- Feito: o painel do voo desce até uma ponta (`public/painel-celular.js`) e o globo ocupa a tela; botão "Instalar no
  celular" no início e em Meus voos (`public/instalar.js`), com o passo a passo quando o navegador não oferece o pedido.
- Testes: `e2e/globo-tela-cheia.spec.js`.
- [ ] Conferir no Samsung Internet: arrastar o painel e instalar
- [x] Prancha: puxador, painel recolhido e botão de instalar, em [Voa Aí · topo e câmera](https://claude.ai/artifact/KUGkLFBG7Sv7QCihqx5SL2), parte "No ar
  desde 26/12/2026". A antiga "Voa Aí · Design" não abre mais nesta conta.

## 26/12 — Voo atrasado e avisos (PR 6, no ar desde 10:54)
Teste real com o G3 1010 (CGH → SDU), que ficou mais de 1 h taxiando sem o app avisar o atraso.
- Feito: placa "Taxiando"; atraso sem novo horário na tela e no push; consulta a cada 10 min no taxi; aviso "está
  chegando" no agendador; "Me avisar" com um pedido de permissão só e limite de tempo; avião no trajeto; cabeçalho com fundo.
- Testes: `npm test` e `npx playwright test`. O caso real está em `test/voo-atrasado.test.js` e `e2e/voo-atrasado.spec.js`.
- [ ] Testar o primeiro "Me avisar" no Samsung Internet do celular (limpar a permissão do site antes). A trava foi
  reproduzida só com um navegador simulado que não responde.
- [x] Push num voo real: a notificação chegou no celular do André com o G3 1010 (26/12)
- [ ] Conferir num voo real o push de atraso sem horário
- [x] Conexões (`public/viagens.js`): um voo sem novo horário acusa conexão em risco, na tela e no push (PR 9).
  Se o segundo voo também está sem horário, diz que não dá para saber e não manda push (PR 10). Falta ver num voo real.
- [x] Prancha: placa "Taxiando" e trajeto com o avião (mesma prancha)
- [x] "Taxiando" num voo real: LA 3122, saída do portão às 11:33 (26/12)

## 01/12 — ADRs em `docs/adr/` (branch `docs/adrs`)
- As 9 decisões de `docs/07-decisoes.md` viraram um arquivo cada em [docs/adr/](docs/adr/README.md), no formato do
  clareza-no-voto e do agregador-vagas, agora com alternativas e "revisitar quando". O `07-decisoes.md` aponta para lá.
- Novas: 010 (só convidados geram consulta paga), 011 (IP do limite pelo último X-Forwarded-For, IPv6 por /64) e
  012 (CSP estrita com hash do importmap), todas da revisão de segurança de 26/11.
- A ADR 005 corrigida: o código usa `node:sqlite`, não `better-sqlite3`.
- [ ] Medições versionadas (`docs/measurements/`): custo por voo e consultas por fase, saídos de um script.

**Data:** 15/11/2026 · **Branch:** `claude/camera-no-painel-do-voo` (a partir da `main` com os PRs até o #22)

## O que mudou nesta sessão: o app real existe

Os dados simulados saíram. O app agora tem servidor e telas de verdade, seguindo o contrato da [13 · API](docs/13-api.md):

- **`server/`** (Node 22.5+, `node:sqlite`, sem framework): cliente da AeroAPI com novas tentativas e registro de custo em `CHAMADA_API`, um alerta por voo (R1–R3), webhook com deduplicação e aviso de atraso, Web Push (VAPID), agendador (checagens de atraso, rede de segurança, limpeza), login Google real (ID token) com sessão em cookie, busca por rota com cache e limites, e o admin `/api/admin/*`. São 52 testes com `node --test`.
- **`server/dados/`**: 3.245 aeroportos com fuso (OurAirports), nomes em português para 291 aeroportos e nomes de companhias. Gerado por `scripts/gerar-aeroportos.js`.
- **`public/`**: o visual da v2 (globo e painel) e o admin, alimentados só pela API. Inclui service worker, manifest, ícones da PWA e os estados que faltavam (pousou, desviado, avisos bloqueados ou desligados).
- **`prototipo/`** continua como registro histórico.

## 19/11: admin · voos que o app conhece e partidas de um aeroporto

- Cada voo da lista do admin abre a tela dele no app (aba nova). "Ver todos no mapa" abre `/#mapa[/<fase>]`: todos os voos da lista no globo, com lista e filtro por fase, só para admin e sem chamar a AeroAPI (abrir a tela de um voo pode atualizar os dados dele: US$ 0,005 se tiverem mais de 15 min e o voo não terminou).

- **Voos** no admin agora lista tudo o que o app conhece nas últimas/próximas 24 h, por fase (no ar, para decolar, pousados, cancelados), com quem acompanha, consultas e custo. Ver a lista é de graça.
- Botão **Atualizar partidas**, com país e aeroporto escolhidos em listas com busca (padrão Brasil · GRU, lembra a última escolha), quantos voos (15 a 60) e horas para trás (0 a 12 h, via `/flights/departures`, que o Personal libera: testado com 15 saídas de GRU): uma consulta paga a `/airports/{icao}/flights/scheduled_departures`, até 15 voos das próximas 6 h; cache de 10 min por aeroporto. Testado na AeroAPI real (Personal): 15 partidas de GRU. Preço exato não confirmado (US$ 0,005 a 0,02); o painel registra 0,02.
- [ ] Conferir no portal da FlightAware ([uso](https://pt.flightaware.com/aeroapi/portal/usage)) quanto a consulta de partidas custou de verdade e ajustar `PRECOS.aeroporto`

## 19/11: chave da AeroAPI ativa, plano sem alertas

- Chave em `AEROAPI_KEY` no `.env` e no Railway (produção responde `"aeroapi": true`). `GET /account/usage` respondeu 200.
- O plano Personal **não tem alertas nem `/canonical`** (401 "only available on Standard and Premium tiers"). Busca por número, voo por id e busca por rota funcionam.
- Sem alertas, o agendador consulta o voo por fase e avisa decolou, pousou, portão, cancelado e desviado ([ADR 009](docs/adr/009-plano-personal-agendador-consulta-o-voo.md)). Testado contra a AeroAPI real: `TP103` achado sem `/canonical`, US$ 0,005.
- [ ] Depois do merge: acompanhar um voo real que decole em breve e conferir os avisos no celular e o custo no admin
- [ ] Se o app abrir ao público: plano Standard (licença) e, com ele, os alertas voltam sozinhos

## 16/11: buscar aeroporto digitando

- Depois de escolher o país, "De" e "Para" ganham o campo **"Cidade, aeroporto ou código"** (`public/seletor-aeroporto.js`; funções puras em `public/aeroportos.js`, testadas em `test/aeroportos.test.js`). Digitar filtra os aeroportos do país sem acento ("sao paulo" → GRU e CGH, "ssa" → Salvador); setas, Home/End, Enter e Esc funcionam; tocar num resultado também. Escolher marca o cartão na grade, que continua como atalho, e passa pela mesma regra de no máximo 3 combinações.
- Leitor de tela: combobox + listbox (WAI-ARIA APG) e um `role="status"` que anuncia "3 aeroportos…", "Nenhum aeroporto com…" e "Marcado: SSA, Salvador".
- A busca é só dentro do país escolhido. Buscar a cidade direto, sem escolher o país antes, precisaria de uma rota nova no servidor (hoje só há `/api/lugares/aeroportos?pais=`).
- [ ] Prancha de design: componente "busca de aeroporto" (vazio, filtrando, sem resultado, já marcado)
- [ ] Testar com leitor de tela de verdade (NVDA/TalkBack): NAO_EXECUTADO

## 16/11: "Para" começa vazio e testes E2E

- O "Para" da busca por rota vinha com o país do idioma do aparelho (`navigator.language`; `pt-BR` → Brasil, com a grade inteira de aeroportos). A especificação (docs/12, "Fluxo na tela") não pedia isso. Agora "De" e "Para" começam vazios.
- E2E com Playwright (`npm run test:e2e`, pasta `e2e/`): sobe o servidor com a AeroAPI simulada na porta 3107 e banco `dados/e2e.sqlite`, em desktop (1440×900) e celular (360×740). O Playwright está fixo na 1.61.1, cujo Chromium (1228) já estava baixado nesta máquina; em outra, rodar `npx playwright install chromium`.
- `e2e/capturas.spec.js` tira as capturas dos PRs: `CAPTURAS=<pasta> npx playwright test capturas --project=desktop`.

## 15/11: país com bandeira na busca por rota

- O `<select>` nativo de país virou um campo com busca e bandeira (`public/seletor-pais.js`, funções puras em `public/paises.js`). A lista abre logo abaixo do campo, com no máximo 320 px de altura (antes o navegador abria até o topo do monitor). Digitar filtra sem acento ("japao", "jp", "sul"); setas, Enter, Esc e Tab funcionam.
- Bandeiras: fonte `public/fontes/bandeiras.woff2` (Twemoji Country Flags, 78 KB, CC-BY 4.0; crédito em `public/fontes/CREDITOS.md`), só para os caracteres de bandeira. Assim aparecem também no Windows.
- Testado no navegador a 1440×900 e 375×812 contra o simulador.
- [ ] Prancha de design: componente "campo de país" (fechado, aberto, filtrando, sem resultado, indisponível)
- Aeroportos agora vêm por movimento (rotas regulares diretas no `routes.dat` da OpenFlights, campo `rotas` em `aeroportos.json`): Japão → Narita, Brasil → Guarulhos. A base de rotas é de 2014; um aeroporto novo pode ficar atrás. Ao regerar `aeroportos.json`, subir `VERSAO_LUGARES` em `public/app.js` (cache de 1 dia no navegador).

## 15/11: câmera junto do painel do voo

- Prancha de opções: [Voa Aí · topo e câmera](https://claude.ai/artifact/KUGkLFBG7Sv7QCihqx5SL2). Ela mostra o layout de hoje, três caminhos no desktop (A, B e C) e dois no celular. Escolhido: **B**.
- **Desktop:** a câmera saiu do topo e fica em cima dos números do voo (Falta · Chega · Posição), no canto de baixo à direita, num bloco só. O topo ficou só com "Meus voos" e "Entrar".
- **Celular:** a câmera fica numa barra na borda de baixo do globo.
- **Botões:** ícone + palavra, 52 px de altura, e o modo escolhido em azul-céu, em vez do branco.
- [ ] Atualizar a prancha **Voa Aí · Design** (componente da câmera e telas de status). Nesta sessão, a conta não conseguiu abrir a prancha ("não encontrada"); conferir o compartilhamento.

## 15/11: busca por rota com escala

- Na busca por rota, a opção **"Incluir voos com uma escala"** traz também viagens com uma escala (ex.: Guarulhos → Narita como EK262 + EK318 por Dubai). Ao tocar numa, a confirmação mostra "É esta viagem?" com os dois trechos e a conexão; **"Me avisar dos 2 voos"** acompanha os dois com o mesmo apelido.
- AeroAPI: `connection=onestop`, sem data (devolve as próximas saídas) e com a ressalva de que a lista pode vir incompleta. Mais uma consulta por par: ≈ US$ 0,10 por par com a opção marcada.
- Conferido no simulador, do começo ao fim, em 1440×900 e 375×812. **Não testado com a AeroAPI real:** falta ver o quanto a lista de escalas vem completa para Brasil → Japão.
- [ ] Com a chave: testar `GRU → NRT` com escala e conferir o formato dos `segments`

## 15/11: viagem com conexão

- Voos acompanhados que se encadeiam (sai de onde o outro chega, até 24 h depois, mesmo apelido) viram uma **viagem** (`public/viagens.js`, ADR-008). Não mexe no banco nem na API.
- **Meus voos:** um cartão por viagem (rota GRU → DXB → NRT, frase de onde ela está, os trechos e a conexão entre eles: escala, apertada abaixo de 45 min, ou pode perder).
- **Status:** a seção "Viagem até Tóquio · trecho N de M" com os outros trechos. No globo aparecem todos os trechos: o que já voou como rastro, o que falta tracejado, o destino final com halo e um rótulo só por viagem.
- Conferido no localhost em 1440×900 e 375×812, com a conexão simulada EK262 + EK318. São 68 testes.
- **Adicionar a conexão pelo status:** num voo acompanhado sem viagem, o cartão "Tem conexão em Dubai?" pede o número do próximo voo. O app procura o primeiro voo com esse número que sai de Dubai depois da chegada, até 24 h. Se nenhum sair depois, aceita um que sai até 3 h antes, porque este voo pode estar atrasado. O voo achado é seguido com o mesmo apelido e os dois viram a viagem.
- Correção: a simulação agora usa **sempre** `dados/simulado.sqlite`. Antes, o `DB_CAMINHO` do `.env` fazia ela gravar no banco de desenvolvimento. As linhas simuladas foram apagadas de lá; há uma cópia de antes da limpeza no scratchpad da sessão.
- **Aviso de conexão em risco** (`server/conexoes.js`, no agendador a cada minuto): push quando a troca de avião fica pior que a planejada. Primeiro "Conexão apertada em Dubai", depois "Ana pode perder a conexão em Dubai", e "Conexão em Dubai em dia" se o atraso for recuperado. Cada nível avisa uma vez (tabela `AVISO_CONEXAO`, migração 3). Vai para os aparelhos de quem acompanha o 2º trecho.
- Na simulação, a EK262 sai 35 min atrasada nos ciclos ímpares (sobram 15 min em Dubai). Conferido: o agendador gravou o aviso "apertada". O push real não foi testado num aparelho.
- [x] Prancha de design: cartão de viagem, linha de conexão (apertada, pode perder, sem novo horário) e o ícone `i-conexao`, em
  [Voa Aí · topo e câmera](https://claude.ai/artifact/KUGkLFBG7Sv7QCihqx5SL2), parte "No ar desde 26/12/2026"

## 15/11: voos simulados (sem a chave)

- `npm run simular` sobe o servidor com uma **AeroAPI simulada** (`server/simulador.js`) e um banco à parte, `dados/simulado.sqlite`. A simulação não liga em produção.
- Voos de teste, curtos e em ciclo, sempre com um no ar: **TP1018** (OPO→MAD, 8 min), **TP103** (LIS→GRU, 40 min), **G31402** (GRU→SDU, 10 min), **AD4510** (VCP→REC, 20 min) e **LA8084** (GRU→LHR, 60 min). A busca por rota também funciona nesses pares.
- **Conexão Brasil → Japão:** **EK262** (GRU→DXB, 30 min) e **EK318** (DXB→NRT, 25 min), com 50 min de portão a portão em Dubai. Siga as duas pernas com o mesmo apelido e veja as duas em Meus voos. O app ainda não junta as pernas numa viagem: cada uma é um voo, e os rótulos se sobrepõem no aeroporto da escala.
- Um selo "Dados simulados" aparece na tela. No status, o avião avança no globo a cada 2 s, sem consultar a API de novo (vale também para voos reais).
- O histórico da AeroAPI (`/history/flights/{ident}`, US$ 0,02 por consulta; `/track` US$ 0,06) está disponível desde 2011, mas mostra voos que já terminaram. Não serve para ver o avião andando ao vivo; serviria para um "replay" de voo passado.

## 15/11: avião 3D

- Câmera nova **De perto**: perseguição atrás e acima do avião. Perto dele, o marcador vira o modelo 3D low-poly (`public/aviao3d.js`), com duas famílias pelo `aircraft_type`, sombra no chão, rastro fino até a cauda e aeroportos menores.
- Conferido no localhost com dois voos de teste no banco local (LIS→GRU A339 e OPO→MAD A20N), em 1440×900 e 375×812. Os voos de teste foram apagados.
- Mapa do globo mais legível: mais contraste entre terra e oceano, linha de litoral e divisas entre países, que ficam mais nítidas de perto.
- [ ] Atualizar a prancha de design (marcador e modelo de perto, botão De perto, novas cores de terra e oceano, litoral e divisas)
- [ ] Testar a 60 fps num celular intermediário com o modo De perto

## 15/11: proteção de custo

- **Limite por IP:** 40 consultas a cada 10 min por rede (ajustável em Limites), 20 logins a cada 10 min e 240 pedidos por minuto no resto da API. Quando passa do limite, a API responde `429 muitos_pedidos` com `Retry-After`. No Railway, o IP vem do `X-Real-IP`.
- **Teto duro:** padrão de 2 × o teto do mês. Ao chegar nele, nenhuma chamada paga sai para a AeroAPI até o mês virar (`503 teto_duro`); apagar alerta continua.
- **Avisos de gasto:** push nos aparelhos dos admins a 50% e 80% do crédito, no teto do mês e no teto duro, uma vez por mês cada. O cartão "Avisos de gasto" fica em Limites, com os botões "Receber neste aparelho" e "Enviar aviso de teste".
- São 59 testes.

## Estado

- **Funciona sem a chave da AeroAPI:** o servidor sobe e todas as telas carregam. A busca por número e por rota mostra "O serviço de voos ainda não está configurado".
- **Testado no localhost:3000:** início, rota (países e aeroportos reais) e entrar (botão oficial do Google) em 1440×860, sem erro no console.
- **Não testado com dados reais:** voo real, webhook real, push real, login Google completo (a origem `http://localhost:3000` foi incluída no cliente OAuth em 14/11; o Google pode levar alguns minutos para aplicar), iOS, `/v/<id>`, desviado e no portão.

## Próximos passos

- [x] **Chave da AeroAPI.** Ativa desde 19/11/2026, no `.env` e no Railway.
- [x] `npm run buscar-voo -- TP103` com a chave real (19/11)
- [ ] Um voo real de ponta a ponta (Marco 1 e critérios de aceite da [02](docs/02-v1-alertas.md#critérios-de-aceite-da-v1))
- [x] Login Google e painel `/admin/` testados em produção
- [ ] Depois do merge: em https://voaai.up.railway.app/admin/#limites, tocar em "Receber neste aparelho" no celular e em "Enviar aviso de teste"
- [ ] E-mail nos avisos de gasto (precisa de um serviço de envio, ex.: Resend, e da chave dele)
- [x] Deploy no Railway em 14/11/2026: projeto `voa-ai`, serviço `voa-ai`, volume em `/data`, variáveis do `.env`, domínio **https://voaai.up.railway.app** (porta 8080)
- [x] Repositório GitHub ligado ao Railway: cada merge na `main` publica sozinho
- [x] `AEROAPI_KEY` no Railway (19/11)
- [ ] Migrar `railway.json` para `.railway/railway.ts` antes de 01/12/2026 (`railway config migrate`)
- [x] Alertas do admin a 50% e 80% do crédito (push) e limite por IP
- [ ] Incluir em "Público-alvo → Usuários de teste" quem mais for testar o login
- [ ] Prancha Admin · Visão geral: trocar "dia 25" por "dia 24"
- [ ] Prancha: placa mini em Meus voos (v1) e os estados novos (pousou, desviado, avisos bloqueados)
- [ ] Testar o globo num celular intermediário (meta de 60 fps) e com leitor de tela
- [ ] Levar three.js, world-atlas e fontes do CDN para `public/` (doc 11)

## Comandos úteis

- Ver o avião andar sem a chave: `npm run simular` e buscar `TP103` (ou a configuração "simulado" do `.claude/launch.json`).

- Produção: https://voaai.up.railway.app (saúde em `/saude`). Logs: `railway logs --service voa-ai`. Deploy manual: `railway up --service voa-ai --detach`.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

- App: `http://localhost:3000` (no Claude, configuração `app` em `.claude/launch.json`). Admin: `http://localhost:3000/admin/`.
- Protótipo antigo: `python -m http.server 8741 --directory prototipo` (configuração `prototipo`).
- Buscar um voo pelo terminal: `node --env-file=.env scripts/buscar-voo.js TP103`.
- Regerar os aeroportos: `node scripts/gerar-aeroportos.js`.
- O `.env` (fora do git) já tem `GOOGLE_CLIENT_ID`, `ADMIN_EMAILS`, `SESSAO_SEGREDO`, VAPID e `WEBHOOK_SEGREDO`. `AEROAPI_KEY` também, desde 19/11.

# ADR 008: Viagem com conexão deduzida dos voos acompanhados

| | |
|---|---|
| **Status** | Aceita |
| **Data** | 2026-11-15 |
| **Onde** | `public/viagens.js` (front e servidor), `server/conexoes.js` |

## Contexto

Quem vem do Japão passando por Dubai faz dois voos. O app acompanhava cada voo solto: dois cartões sem relação, dois
aviões e rótulos sobrepostos no aeroporto da escala. Nada dizia se a troca de avião estava em risco.

## Decisão

A viagem é **deduzida**, não cadastrada. O voo B continua o voo A quando sai do aeroporto onde A chega, até 24 h depois,
e é da mesma pessoa (mesmo apelido, ou um dos dois sem apelido).

- Em Meus voos, as pernas viram um cartão de viagem, com a frase de onde a pessoa está e a conexão entre os trechos
  (escala; apertada abaixo de 45 min; pode perder).
- No status, uma seção mostra todos os trechos.
- No globo, o que já voou fica como rastro e o que falta fica tracejado, com um rótulo só por viagem.

## Alternativas consideradas

| Alternativa | Por que não |
|---|---|
| Cadastrar a viagem (agrupar os voos à mão) | Mais uma tela e mais um passo, e o caso comum se resolve sozinho |
| Usar a reserva da companhia | A AeroAPI não tem esse dado |

## Consequências

- Nenhuma mudança na API e nenhum custo a mais na AeroAPI. Cada perna continua com os próprios avisos.
- O agendador faz a mesma dedução no servidor (mesmo `public/viagens.js`). Ele manda push quando a conexão fica pior
  que a planejada (apertada, depois pode perder) e uma vez quando ela volta ao normal.
- Se o primeiro voo está atrasado sem novo horário, o risco conta do mais cedo que ele pode chegar (desde 26/12/2026). A
  junção dos trechos continua pela hora da companhia, para a viagem não se separar enquanto o atraso cresce.
- Se o segundo voo também está no chão sem novo horário, o app não acusa perda: diz que ainda não dá para saber e não
  manda push até a companhia dar a hora.
- Uma conexão que a companhia já vendeu apertada não gera aviso. Cancelado e desviado ficam com o aviso do próprio voo.
- Uma ida e volta no mesmo dia, com o mesmo apelido e menos de 24 h de intervalo, é lida como conexão.

## Revisitar quando

Os falsos positivos (ida e volta lida como conexão) aparecerem no uso real, ou alguém pedir para separar duas pernas à mão.

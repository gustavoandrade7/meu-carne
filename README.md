# Meu Carnê

**Um carnê que você paga para você.** A pessoa diz quanto quer juntar e até quando, vê quanto guardar por mês e preenche uma folha do carnê a cada aporte.

- No ar: https://meu-carne.1milhaocom30.workers.dev
- Painel de origens: https://meu-carne.1milhaocom30.workers.dev/origens
- Atividades: [issues](../../issues?q=is%3Aissue) e [pull requests](../../pulls?q=is%3Apr)

## O que foi pedido e onde está

| Pedido | Solução |
| --- | --- |
| Cadastrar meta | Nome, valor, data limite e, se quiser, quanto já tem e rendimento esperado. Dá para ter várias metas |
| Quanto economizar por mês | Valor do mês, quanto já foi guardado nele e quanto falta. Recalcula quando a pessoa atrasa ou adianta |
| Registrar movimentações | Aporte, retirada e rendimento, com data e observação |
| Indicador de progresso | As folhas do carnê, o percentual e o gráfico do saldo contra o plano |
| Aplicação no ar | Cloudflare Workers |
| Página inicial com UTM (diferencial) | Simulador na abertura, origem gravada por visita e painel de conversão |

Além do pedido: previsão de chegada pelo ritmo real, simulador "e se eu guardar outro valor?" e planilha CSV.

## Como a conta funciona

Tudo fica em [`public/js/calculo.js`](public/js/calculo.js), em funções puras e testadas.

1. O prazo vira ciclos de um mês, contados do dia do cadastro. Só entram meses inteiros, então o valor sempre cabe no prazo.
2. `valor mensal = (objetivo - saldo no começo do ciclo) / ciclos que restam`, arredondado para cima no centavo.
3. A base é o saldo do **começo** do ciclo. Se fosse o saldo atual, o valor mudaria a cada aporte e a pessoa nunca saberia se já cumpriu o mês.
4. Atrasou? No ciclo seguinte a diferença se divide pelos meses que sobram.
5. Com rendimento esperado, usa a fórmula de depósitos mensais com juros compostos. É estimativa: o saldo só muda com o que a pessoa registra.

Dinheiro é inteiro em centavos, para não ter erro de arredondamento. "Hoje" é sempre o dia em São Paulo.

## Como as visitas são contadas

- Origem é o `utm_source`; sem ele, o site de onde a pessoa veio; sem os dois, `direto`.
- Recarregar em até 30 minutos é a mesma visita. Outro link com UTM é visita nova.
- Uma visita converte no máximo uma vez, na criação da meta.
- O crédito vai para a última visita com origem conhecida nos últimos 30 dias.

## Tecnologias e por quê

- **JavaScript sem framework e sem etapa de build.** São três telas. O mesmo arquivo de cálculo roda no navegador, no servidor e nos testes.
- **Cloudflare Workers + D1 (SQLite).** Site, API e banco num lugar só, sem servidor para cuidar.
- **Nenhuma dependência instalada.** O `npx` baixa o Wrangler, a ferramenta da Cloudflare.

```
public/       páginas, estilo e módulos do navegador
src/          API e validação
migrations/   estrutura do banco
testes/       cálculo (unitário) e API (de ponta a ponta)
```

## Segurança e privacidade

- Sem cadastro: um código aleatório num cookie `HttpOnly` identifica o navegador. O banco guarda só o hash dele.
- Toda consulta filtra pela pessoa. Há teste provando que uma não vê nem altera a meta da outra.
- O saldo é conferido dentro do próprio comando SQL, então dois cliques simultâneos não deixam saldo negativo.
- Texto digitado nunca vira HTML, há limite de gravações por minuto e o painel de origens só mostra totais.

## Rodar no seu computador

Precisa do Node 22 ou mais novo.

```
npm run dev        # http://localhost:8787
npm test           # cálculo
npm run test:api   # API, com o dev rodando em outro terminal
```

Para publicar na sua conta da Cloudflare: `npx wrangler@4 d1 create meu-carne`, troque o `database_id` no `wrangler.jsonc` e rode `npm run publicar`.

## Limites conhecidos

- As metas ficam presas ao navegador: limpar os cookies, ou passar um ano sem abrir, perde o acesso ([próximo passo](../../issues?q=is%3Aissue+is%3Aopen)).
- O painel de origens é público de propósito, para a avaliação. Em uso real ficaria atrás de login.
- Bloqueadores de rastreamento podem impedir o registro de algumas visitas.

## Uso de IA

O código foi escrito com o Claude Code, do planejamento aos testes.

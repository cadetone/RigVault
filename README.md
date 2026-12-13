# RigVault

Sistema pessoal de controle de mineração Kryptex: registro de equipamentos (GPUs e CPUs, com hashrates e potência), saques com cotações de BTC e dólar (PTAX) da data de cada saque, saldo atual, rendimentos mensais, consumo de energia em kWh com tarifa editável, ROI/payback e simulador de novos equipamentos.

> **Sua operação blindada, seus lucros no controle.**
> Secure your hash. Maximize your yield.

## Identidade visual

- **Nome:** RigVault
- **Logo:** escudo prateado/verde com as letras **RV** e trilhas de circuito (`public/logo-rigvault.png`, recortado fielmente da arte enviada, sem redesenho)
- **Wordmark:** **Rig** em prateado/branco + **Vault** em verde
- **Slogan:** "Sua operação blindada, seus lucros no controle."
- **Slogan secundário:** "Secure your hash. Maximize your yield."
- **Valores:** Segurança | Controle | Eficiência | Tranquilidade

### Paleta de cores oficial

| Cor | Código | Uso |
|---|---|---|
| Azul Marinho | `#0B1F44` | Fundo/base, cartões sobre fundo mais escuro |
| Verde Esmeralda | `#00C896` | Destaque principal: botões, valores positivos, gráficos, barras de progresso |
| Âmbar Dourado | `#F4B400` | Alertas e destaques secundários, com parcimônia (ex.: linha do ritmo médio (bruto total ÷ dias entre o 1º e o último saque × 30,44), mês atual, energia) |

Tema escuro azul-marinho profundo, cartões escuros com borda sutil, texto claro de alto contraste e verde-esmeralda nos acentos.

## O que o app faz

- **Equipamentos:** cadastro completo (preço, parcelas, data de chegada, algoritmo, hashrate, potência medida ou TDP estimado, status e observações), com edição e exclusão.
- **Saques Kryptex (lista recolhida por padrão, botão "Mostrar saques"/"Ocultar saques"):** data, código, método, USDT recebido, taxa, quantidade em BTC, fechamento do BTC e dólar PTAX da data; o valor em reais é calculado (USDT × PTAX).
- **Saldo:** foto do saldo Kryptex (total, disponível, pendente, all-time) com cotação do BTC editável.
- **Cotações:** o cartão "DÓLAR PTAX · VENDA" mostra a **PTAX de venda do fechamento oficial do Banco Central do Brasil** (API pública Olinda/PTAX, sem chave), do último dia útil publicado, com a data do fechamento exibida no cartão e 4 casas decimais — nunca dólar comercial/turismo/intradiário. Atualiza ao abrir e no botão "Atualizar"; se a API do BCB falhar, mantém o último fechamento registrado, rotulado como tal. "BTC EM REAIS" usa essa mesma PTAX de venda. Layout responsivo conferido para celular (~360–430px), sem rolagem horizontal da página.
- **Rendimentos mensais:** gráfico de barras com valor em R$ por barra, destaque do melhor mês e do mês atual, linha do ritmo médio (bruto total ÷ dias entre o 1º e o último saque × 30,44), tooltip ao passar o mouse, detalhe ao clicar e lista mensal com variação e acumulado. Meses parciais são marcados e ficam fora da média de mês completo.
- **Energia / kWh:** visão macro do consumo (potência total × horas/dia editáveis), tarifa R$/kWh editável e consumo mensal medido opcional. Tarifa zero = custo zero, mas o kWh continua visível.
- **ROI / payback:** percentual recuperado do investimento registrado, valor restante e estimativa de meses no ritmo médio (bruto total ÷ dias entre o 1º e o último saque × 30,44).
- **Simulador:** preço, hashrate (valor + unidade TH/s, GH/s, MH/s ou kH/s), investimento à vista ou parcelado (nº de parcelas, padrão 10, com valor da parcela calculado do preço e editável), rendimento por dia (USDT/dia ou R$/dia, convertidos pelo dólar) com o rendimento do mês calculado automaticamente (dia × 30,44), dólar, consumo e tarifa → rendimento mensal, líquido mensal, payback, resultado em 12 meses, parcela mensal (se parcelado) e se o líquido cobre a parcela, com hashrate no resumo/veredito.
- **Parâmetro Pearl (PRL) no simulador — base WhatToMine:** fonte https://whattomine.com/coins/469-prl-pearl, dados do `https://whattomine.com/coins.json` público (sem chave; a API `/api/v1` exige token e não é usada). O app lê a moeda Pearl (id 469, tag PRL): cotação em BTC (`exchange_rate`), dificuldade, hashrate da rede, tempo e recompensa de bloco e `estimated_rewards`. **Fórmula:** o `estimated_rewards` do WhatToMine refere-se ao hashrate padrão da calculadora da Pearl, **207 TH/s**, então produção/dia = hashrate informado (TH/s) × `estimated_rewards` ÷ 207; preço derivado da PRL = cotação em BTC × BTC em US$ do app, e R$ pelo dólar PTAX (ou o dólar informado no simulador); mês = dia × 30,44. A tela mostra fonte com link, preço derivado, dificuldade, hashrate da rede, recompensa/bloco, produção por 100 TH/s e data/hora da busca. Ao abrir e ao clicar em "Atualizar"/"Recalcular pelo WhatToMine", o app tenta buscar o `coins.json` no navegador; a resposta não traz `Access-Control-Allow-Origin`, então a busca direta pode ser bloqueada por CORS na Vercel: nesse caso usa o último parâmetro registrado (inicial: 13/12/2026 ~19h20 — cotação 0,00003364 BTC, dificuldade 67.888.583, rede 101.105,49 Ph/s, bloco de 189s com recompensa de 2.097,57 PRL, `estimated_rewards` 1,8650 PRL/dia para 207 TH/s, ou seja 0,90097 PRL/dia por 100 TH/s), sempre rotulado como "último parâmetro registrado" com a data. Se uma busca futura funcionar, o parâmetro é salvo no navegador e vira o último registrado. Edição manual do rendimento/dia sobrescreve até recalcular.

Os dados iniciais (equipamentos, 6 saques de 23/10 a 29/11/2026 com cotações, saldo de 13/12/2026 e energia zerada) vêm registrados e são editáveis na tela. O botão "Restaurar dados iniciais" volta a esse ponto.

## Como rodar localmente

Pré-requisito: Node.js instalado.

No Windows (PowerShell), dentro da pasta do projeto:

```powershell
npm.cmd install
npm.cmd run dev
```

Depois abra o endereço que o Vite mostrar, normalmente `http://localhost:5173/`. Para parar, `Ctrl + C`.

Para gerar a versão de produção:

```powershell
npm.cmd run build
npm.cmd run preview
```

## Como subir no GitHub

1. Crie um repositório **vazio** chamado `rigvault` em https://github.com/new (sem README, sem .gitignore, sem licença — o projeto já traz os dele).
2. Extraia o projeto em `C:\Projetos\rigvault` e, no terminal do VS Code nessa pasta, rode um de cada vez:

```powershell
git init
git add .
git commit -m "Primeira versão RigVault"
git remote add origin https://github.com/cadetone/rigvault.git
git branch -M main
git push -u origin main
```

## Como publicar na Vercel

1. Na Vercel, **Add New → Project** e importe o repositório `rigvault`.
2. Confira o preset **Vite** (build `npm run build`, saída `dist`) e clique em **Deploy**.
3. Se aparecer tela de login da Vercel ao abrir o link, desative **Settings → Deployment Protection → Vercel Authentication** e faça redeploy.

## Limitação importante: dados no navegador

Esta versão standalone **não tem banco de dados compartilhado**: equipamentos, saques, saldo e energia ficam no `localStorage` do navegador de cada aparelho. O que você cadastrar no computador não aparece no celular, e limpar os dados do navegador apaga os registros (use "Restaurar dados iniciais" para voltar ao ponto de partida).

Próximo passo para produção de verdade: um backend com banco de dados (ex.: PostgreSQL na VPS, com API própria), para os dados sincronizarem entre aparelhos e ficarem salvos com backup.

Sem chaves de API e sem segredos neste projeto: a PTAX vem da API pública do Banco Central (Olinda), o BTC de API pública e o parâmetro Pearl (PRL) do `coins.json` público do WhatToMine, sem token (com fallback rotulado se o navegador bloquear a busca por CORS); as cotações de cada saque ficam registradas no saque. Nunca commite senhas, tokens ou chaves no Git.

## Stack

Vite + React + TypeScript, CSS puro, pt-BR.

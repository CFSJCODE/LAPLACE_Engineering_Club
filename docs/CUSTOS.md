# Custos e preços da Laplace (dez/2026)

Estudo que define a tabela de preços **v2 · custos reais · dez/2026**. Os preços pesquisados foram coletados em 14/12/2026. Quando não houve fonte direta, o valor aparece como **estimativa** e deve ser confirmado com cotação antes da compra. O espaço ainda não está em operação. Local, área e ocupação são hipóteses de planejamento.

## Resultado

| Diária | Antes (v1, hipótese) | Agora (v2) | Upgrade a partir da anterior |
|---|---|---|---|
| Projeto | R$ 69 | **R$ 369** | — |
| Bancada | R$ 109 | **R$ 389** | + R$ 20 |
| Instrumentação | R$ 159 | **R$ 409** | + R$ 20 |

| Impressão 3D (sob orçamento) | Antes | Agora |
|---|---|---|
| Preparo do arquivo | R$ 8,00 | **R$ 12,00** |
| Material (PLA/PETG) | R$ 0,30 por grama | **R$ 0,20 por grama** |
| Tempo de máquina | R$ 0,20 por minuto (R$ 12/h) | **R$ 3,50 por hora** |
| Exemplo: 60 g em 1 hora | R$ 38,00 | **R$ 27,50** |

Com 60% de ocupação (66 das 110 diárias do mês), a operação fecha o mês com cerca de **R$ 4.213 de resultado, 16,6% da receita**. O equilíbrio fica em **54 diárias por mês (49% de ocupação)**. Abaixo de 50%, o mês fecha no prejuízo.

## Tabela v3 · planos e VIP (14/12/2026)

A v3 mantém os custos da v2 e corrige a escada entre os planos, que estava plana demais (R$ 20 por degrau):

| Diária | v2 | v3 | Degrau | Por quê |
|---|---|---|---|---|
| Projeto | R$ 369 | **R$ 369** | — | Já estava no piso calculado (R$ 367,29). |
| Bancada | R$ 389 | **R$ 399** | + R$ 30 | Cobre o custo variável maior (pontas, fluxo, desgaste) com folga sobre o piso de R$ 380,77. |
| Instrumentação | R$ 409 | **R$ 459** | + R$ 60 | O osciloscópio é único: só existe uma diária dessas por dia, e ela ocupa os instrumentos que nenhuma outra estação pode usar. |

### Assinatura VIP

Para quem vem toda semana. Cada ciclo dura um mês a partir do pagamento.

| | VIP Mensal | VIP Anual |
|---|---|---|
| Preço | **R$ 1.990/mês** | **R$ 19.900/ano** (12 meses pelo preço de 10) |
| Diárias inclusas por ciclo | 6, em Projeto ou Bancada | 6, em Projeto ou Bancada |
| Instrumentação com crédito | paga só a diferença com desconto (R$ 51) | paga só a diferença com desconto (R$ 48) |
| Desconto nas diárias além das inclusas | 15% | 20% |
| Agenda | 90 dias à frente (avulsas: 60) | 90 dias à frente |
| Custo efetivo de cada diária inclusa | R$ 331,67 (17% abaixo da Bancada) | R$ 276,39 (31% abaixo da Bancada) |

- **Créditos não acumulam** entre ciclos. Cancelar até 24 horas antes devolve o crédito; depois disso ele é consumido, como na diária avulsa.
- **Vagas limitadas a 8 assinaturas** (configurável em `settings/business.vipMaxMembers`). Com todas usando os 6 créditos, são 48 das 110 diárias do mês (44%), e sobram estações para as avulsas.
- **Margem de contribuição por diária inclusa** (receita líquida de imposto e taxa, menos o custo variável de Bancada): R$ 286 no Mensal e R$ 236 no Anual. O custo fixo por diária é de R$ 274 com 60% de ocupação e de R$ 235 com 70%. O Mensal paga a sua parte do custo fixo a partir de 58% de ocupação; o Anual, a partir de 70%. O Anual troca margem por receita garantida de 12 meses e só se paga com a casa cheia, por isso as vagas são limitadas.
- **Faturamento:** a assinatura entra como receita em parcelas mensais (uma por ciclo), e as diárias usadas com crédito entram no custo variável do dia em que foram usadas.

## Por que a diária subiu tanto

Cada estação usa a workstation e o monitor de referência pedidos: Dell Pro Max Tower T2 e Dell UltraSharp 52. Só esse conjunto soma cerca de **R$ 64.400 por estação** e responde por **82% do investimento**. Pagar o conjunto em 5 anos custa R$ 5.367 por mês, quase um terço dos custos fixos. A tabela v1 foi feita antes dessa escolha de equipamento e não cobria esse custo.

## Investimento inicial (R$ 392.971)

| Item | Qtd. | Unitário | Total | Fonte |
|---|---|---|---|---|
| Dell Pro Max Tower T2 (Core Ultra 9 285, 64 GB ECC, RTX PRO 4000 Blackwell 24 GB, SSD 256 GB + 4 TB, HDD 2 TB) | 5 | R$ 41.900 | R$ 209.500 | **Estimativa:** base na Dell Brasil (R$ 16.695,94) + RTX PRO 4000 Blackwell no varejo (R$ 20.159,04 no Pix, Infotecdez) + R$ 5.000 de memória e armazenamento. Confirmar no configurador da Dell. |
| Dell UltraSharp 52 U5226KW | 5 | R$ 22.499,00 | R$ 112.495 | Dell Brasil |
| Estação de solda Hakko FX-888D | 3 | R$ 1.329,05 | R$ 3.987 | MRE Ferramentas (à vista) |
| Fonte de bancada Minipa MPL-3305M | 3 | R$ 3.499,00 | R$ 10.497 | Loja do Mecânico |
| Multímetro Fluke 117 | 3 | R$ 1.290,00 | R$ 3.870 | Lar Pontual |
| Bancada antiestática, manta e pulseira | 3 | R$ 2.500 | R$ 7.500 | Estimativa |
| Ferramentas manuais | 3 | R$ 800 | R$ 2.400 | Estimativa |
| Osciloscópio Rigol DHO1104 (100 MHz, 4 canais, 12 bits) | 1 | R$ 7.104,00 | R$ 7.104 | Distribuidor Rigol (à vista) |
| Microscópio estéreo trinocular Kaisi TX-350E | 2 | R$ 2.579,43 | R$ 5.159 | Magazine Luiza |
| Impressora 3D Bambu Lab P2S Combo (AMS 2 Pro) | 1 | R$ 8.459,10 | R$ 8.459 | nic3d |
| Mobiliário (mesas, cadeiras, recepção) | — | — | R$ 12.000 | Estimativa |
| Climatização, rede e nobreak | — | — | R$ 10.000 | Estimativa |

## Custos fixos mensais (R$ 18.073,59)

| Item | Valor mensal | Base |
|---|---|---|
| Aluguel de 60 m² | R$ 3.808,20 | R$ 63,47/m², média de salas comerciais em São Paulo (FipeZAP, out/2026). O local não está definido. |
| Condomínio e IPTU | R$ 1.142,46 | Estimativa: 30% do aluguel |
| Técnico de atendimento (1 pessoa, 9h às 18h) | R$ 4.937,73 | Salário de R$ 3.130,14 (CAGED, técnico eletrônico em SP) + FGTS, 13º e férias + R$ 900 de vale-transporte e refeição. No Simples (Anexo III), a contribuição patronal vem dentro do DAS. |
| Energia da área comum (ar e iluminação) | R$ 297,00 | 13,5 kWh/dia × 22 dias × R$ 1,00/kWh (Enel SP com impostos, aprox.) |
| Internet fibra empresarial | R$ 300,00 | Estimativa |
| Contabilidade | R$ 700,00 | Estimativa |
| Limpeza e materiais | R$ 400,00 | Estimativa |
| Hospedagem do site e e-mail | R$ 120,00 | Estimativa |
| Seguro dos equipamentos | R$ 480,64 | Estimativa: 1,5% ao ano do investimento, sem a impressora |
| Depreciação de workstations e monitores (5 anos) | R$ 5.366,58 | — |
| Depreciação de bancadas e instrumentos (10 anos) | R$ 337,64 | — |
| Depreciação de mobiliário e infraestrutura (10 anos) | R$ 183,33 | — |

## Custos variáveis por diária

| Diária | Energia e consumíveis | Imposto (6%) e taxa de pagamento (3%) | Total |
|---|---|---|---|
| Projeto | R$ 5,30 (3,3 kWh + limpeza da estação) | R$ 33,21 | R$ 38,51 |
| Bancada | R$ 15,55 (+ pontas, fluxo, desgaste da bancada) | R$ 35,01 | R$ 50,56 |
| Instrumentação | R$ 21,66 (+ desgaste de osciloscópio e microscópio) | R$ 36,81 | R$ 58,47 |

- **Imposto:** Simples Nacional, Anexo III, primeira faixa (6%, até R$ 180 mil de receita em 12 meses). Acima disso a alíquota sobe. A faixa deve ser revista com o contador.
- **Taxa de pagamento:** média ponderada entre Pix (0,99%) e cartão (até 4,98% no recebimento na hora), pelo link de pagamento do Mercado Pago.

## Como o preço foi calculado

Preço = (custos fixos ÷ diárias vendidas + custo variável) ÷ (1 − imposto − taxa − margem)

- Diárias vendidas: 5 estações × 22 dias × 60% = 66
- Margem desejada: 15%

O cálculo dá o piso por diária: R$ 367,29 em Projeto, R$ 380,77 em Bancada e R$ 388,82 em Instrumentação. A tabela arredonda esses valores para cima e mantém degraus de R$ 20 no upgrade. O preço maior de Instrumentação também reflete que a unidade tem um só osciloscópio, o que limita essa diária a uma por dia.

| Ocupação | Diárias/mês | Resultado mensal (mix 40% Projeto, 40% Bancada, 20% Instrumentação) |
|---|---|---|
| 40% | 44 | − R$ 3.215,67 |
| 50% | 55 | + R$ 498,81 |
| 60% | 66 | + R$ 4.213,28 |
| 80% | 88 | + R$ 11.642,24 |

## Impressão 3D

- **Máquina:** Bambu Lab P2S Combo, 5 anos de vida útil e 100 horas de impressão por mês. A depreciação é de R$ 1,41/h, a energia (cerca de 150 W) é de R$ 0,15/h e a manutenção (bicos, placa, correias, estimativa) é de R$ 0,50/h. Total: **R$ 2,06/h**.
- **Material:** PLA Bambu Lab a R$ 89,99–112,24/kg (TerabyteShop, KaBuM). Com 10% de falhas e purga, o custo fica em **R$ 0,12/g**.
- **Preparo:** 15 minutos do técnico a R$ 26,52/h, ou **R$ 6,63**.
- **Preço:** custo ÷ (1 − 6% − 3% − 30% de margem). O resultado é preparo de R$ 12, material de R$ 0,20/g e máquina de R$ 3,50/h.

## O que mais muda o resultado

1. **Workstation e monitor.** Uma configuração mais simples nas 2 estações de Projeto, por exemplo sem a RTX PRO 4000, baixa bastante o investimento e a depreciação.
2. **Ocupação.** Cada 10 pontos de ocupação valem cerca de R$ 3.700 por mês.
3. **Aluguel.** O valor usa a média de São Paulo. Em outro bairro ou cidade, ajuste o aluguel no simulador em `/financeiro/cenarios`.

## Fontes

- [Dell Pro Max Tower T2, Dell Brasil](https://www.dell.com/pt-br/shop/desktop-computers/spd/dellpromaxtowert2fct2250)
- [RTX PRO 4000 Blackwell 24 GB, Infotecdez](https://www.infotecdez.com.br/placa-de-video/placa-de-video-nvidia-rtx-pro-4000-blackwell-24gb)
- [Dell UltraSharp 52 U5226KW, Dell Brasil](https://www.dell.com/pt-br/shop/monitor-com-hub-thunderbolt-dell-ultrasharp-52-u5226kw/apd/210-bthw/monitores-e-acess%C3%B3rios)
- [Bambu Lab P2S Combo, nic3d](https://www.nic3d.com.br/products/impressora-3d-bambu-lab-p2s-combo-ams-2-pro-multi-material-256mm)
- [Filamento PLA Lite Bambu Lab, TerabyteShop](https://www.terabyteshop.com.br/produto/42667/filamento-bambu-lab-pla-lite-1kg-175mm-branco-sem-carretel-a18-w0-175-1000-splfree?p=1747032) e [KaBuM](https://www.kabum.com.br/produto/996515/filamento-bambu-lab-para-impressora-3d-pla-lite-com-carretel-reutilizavel-1-75mm-1kg-preto-a18-k0-1-75-1000-spl)
- [Rigol DHO1104, Raisa](https://www.raisa.com.br/osciloscopio-digital-100mhz-4ch-12bits-hdo1104-rigol)
- [Hakko FX-888D, MRE Ferramentas](https://www.mreferramentas.com.br/soldagem/estacoes/estacao-de-solda/estacao-de-solda-digital-leadfree-70w-hakko-fx-888d)
- [Minipa MPL-3305M, Loja do Mecânico](https://www.lojadomecanico.com.br/produto/346227/21/367/fonte-digital-dupla-5v-minipa-mpl-3305m)
- [Fluke 117, Lar Pontual](https://larpontual.com.br/portal/produtos/medicao-e-precisao/multimetro-true-rms-fluke-117-B077BQ3VVK)
- [Microscópios estéreo, Magazine Luiza](https://www.magazineluiza.com.br/busca/microscopio+solda)
- [Aluguel comercial em São Paulo, FipeZAP via Portas](https://portas.com.br/noticias/aluguel-comercial-acelera-alta-para-132-em-outubro-e-valorizacao-em-2026-passa-de-10-diz-fipezap/)
- [Tarifa Enel SP 2026](https://calculadoraenergia.com.br/tarifa/enel-sp)
- [Salário de técnico eletrônico em SP (CAGED)](https://www.salario.com.br/profissao/tecnico-eletronico-cbo-313215/sp/)
- [Simples Nacional, Anexo III](https://contaazul.com/blog/anexo-3-simples-nacional/)
- [Taxas do link de pagamento, Mercado Pago](https://www.mercadopago.com.br/ferramentas-para-vender/link-de-pagamento)

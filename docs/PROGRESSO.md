# Registro de progresso

Atualizado em 14/12/2026. Legenda: **verificado** (teste automático ou conferência no navegador), **não validado** (implementado sem prova direta), **simulado** (substitui um serviço real), **pendente** (não feito).

## Jornada de reserva

| Item | Situação | Evidência |
|---|---|---|
| Comparação das três diárias (6900, 10900, 15900 centavos) | verificado | página inicial e disponibilidade no navegador; `tests/unit` |
| Catálogo por data e equipamento, manutenção e expediente | verificado | navegador; `lifecycle.test.ts` (manutenção) |
| Datas fora do expediente, passadas ou além do horizonte | verificado | `tests/unit/dates` |
| Cadastro, entrada, saída, verificação de e-mail e recuperação | verificado (entrada/saída no navegador) / não validado no navegador (cadastro e redefinição pelo Firebase) | telas de conta e `curl` dos redirecionamentos |
| Seleção preservada ao entrar | verificado | `/reservar?...` redireciona para `/entrar?next=...` e volta |
| Bloqueio no servidor com prazo, disputa e reenvio | verificado | `concurrency.test.ts` (5 rodadas, 4 sessões simultâneas, chave repetida) |
| Uma diária por pessoa por dia | verificado | `concurrency.test.ts` |
| Pagamento Pix/cartão: aprovação, recusa, expiração, valor divergente, evento repetido | verificado; **simulado** | `lifecycle.test.ts`; fluxo completo no navegador |
| Pagamento tardio vai para conciliação sem reativar a vaga | verificado | `lifecycle.test.ts` |
| Cancelamento com política, estorno e confirmação | verificado | `lifecycle.test.ts` |
| Upgrade 69 → +40 → +50 = 159, recusa e falta de instrumento | verificado | `lifecycle.test.ts` |
| Minhas reservas, detalhe com contagem regressiva e recibo | verificado | navegador |
| Agenda da recepção: conferência, entrada e saída | verificado | navegador (LAP-1001 concluída) |
| Manutenção com aviso às reservas afetadas | verificado | `lifecycle.test.ts`; telas não exercitadas no navegador |
| Financeiro: totais, conciliação, estornos, CSV | verificado | navegador (R$ 337 faturado = 109 + 69 + 159) e CSV baixado |
| Cenários de viabilidade (176, 56,8%, resultado zero; 66,7%) | verificado | `tests/unit/viability`; navegador |
| Isolamento entre contas e regras do Firestore | verificado | `lifecycle.test.ts` (403 em leitura e gravação direta) |
| Webhook HTTP com assinatura | verificado (rejeição) | `curl` sem assinatura → 400; caminho aprovado coberto pelo simulador |
| E-mails | **simulado** | caixa em `/demo/emails` |
| Varredura periódica de bloqueios | não validado | `instrumentation.ts`; a varredura em si é testada |
| Telas em 390 e 1440 px sem rolagem horizontal | verificado | `docs/evidencias/*` e medição no navegador (375 px) |
| Lint, tipos, testes e build | verificado | 0 erros de lint (2 avisos de `<img>` em SVG da marca), 76 testes, build ok |

## Módulos seguintes

| Módulo | Situação |
|---|---|
| Operação e inventário além de manutenção | pendente |
| Fabricação (pedidos de usinagem e impressão) | pendente |
| Clube (comunidade, eventos) | pendente |
| Planos recorrentes | pendente |
| MFA para administração (campo `mfaRequired` existe) | pendente |

## Publicação (14/12/2026)

| Item | Situação | Evidência |
|---|---|---|
| Site no ar em laplaceengineeringclub.vercel.app | verificado | páginas públicas com 200; disponibilidade lê o Firestore real |
| Firestore real sem chave privada (federação Vercel → Google) | verificado | estações e preços vindos do banco na página publicada |
| Regras fechadas ao navegador e índices compostos | verificado | publicados pela API de regras e pelo gcloud |
| Contas de demonstração e caixa simulada fora do site público | verificado | `/demo/emails` responde 404; entrada sem o cartão de contas |
| E-mails de confirmação e redefinição pelo Firebase | não validado | depende da primeira conta real |
| Entrar com Google | verificado no emulador / não validado no site | `tests/db/google.test.ts`; falta a primeira entrada real |
| Pagamentos | **simulado** | sem provedor real |
| Equipamento de referência (Dell Pro Max T2 e UltraSharp 52) | verificado | dados do monitor conferidos em dell.com (produto 210-BTHW) |
| Envio ao GitHub | pendente | nada foi enviado |

## Plataforma e painéis (14/12/2026)

| Item | Situação |
|---|---|
| Painel interno com navegação lateral por papel (admin, recepção, financeiro) | Verificado em 1440 px e 390 px |
| Visão geral da administração, reservas, pessoas e papéis, preços e custos, registro de ações | Verificado; permissões cobertas por teste |
| Tabelas de preço versionadas criadas pelo painel, sem editar as anteriores | Verificado por teste |
| Faturamento e margem com impostos, taxas, custo variável e fixo, gráfico diário | Verificado; cálculo coberto por teste unitário |
| Painel técnico (workstations, impressora 3D, nobreak) com alertas e eventos de queda de energia | Verificado em 1440 px e 390 px; cálculos e recebimento cobertos por teste |
| Recebimento de leituras com chave por equipamento (só o hash no banco, troca invalida a anterior) | Verificado por teste |
| Coletor das workstations (`coletores/workstation.ps1`) | Verificado enviando dados reais desta máquina ao ambiente local |
| Ponte da impressora Bambu (MQTT LAN) e do nobreak (NUT) | Escrita e conferida por sintaxe; falta testar com os aparelhos reais |
| Equipamentos reais ligados ao painel | Pendente: o laboratório ainda não opera; o painel mostra dados simulados identificados |
| Tabela v3: degraus de R$ 30 e R$ 60 entre os planos, descrições dos planos revistas | Verificado; preços cobertos pelos testes de reserva e upgrade |
| Assinatura VIP mensal e anual: pagamento simulado pelo webhook, créditos por ciclo, desconto, agenda de 90 dias, 8 vagas | Verificado em 1440 px e 390 px; regras cobertas por testes unitários e de banco |
| Faturamento com a assinatura em parcelas mensais e o custo das diárias por crédito | Verificado por teste |
| Passe de entrada por QR code e leitura pela câmera na recepção | Verificado no navegador colando o conteúdo do QR; leitura pela câmera depende de dispositivo com câmera; regras cobertas por testes de banco |
| Tabela v4: plano único Execução e Testes com bancada completa (instrumentos, ferramentas, acessórios e insumos em cada bancada); Instrumentação encerrado; VIP recalculado | Verificado no navegador; regras cobertas por testes |
| Fabricação e clube (próximos módulos) | Pendente |

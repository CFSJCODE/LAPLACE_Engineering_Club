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
| Lint, tipos, testes e build | verificado | 0 erros de lint (2 avisos de `<img>` em SVG da marca), 43 testes, build ok |

## Módulos seguintes

| Módulo | Situação |
|---|---|
| Operação e inventário além de manutenção | pendente |
| Fabricação (pedidos de usinagem e impressão) | pendente |
| Clube (comunidade, eventos) | pendente |
| Planos recorrentes | pendente |
| MFA para administração (campo `mfaRequired` existe) | pendente |

## Publicação

Pendente e dependente de autorização: projeto Firebase real, regras e índices publicados, variáveis na Vercel e provedores reais de pagamento e e-mail. Nada foi enviado ao GitHub nem publicado.

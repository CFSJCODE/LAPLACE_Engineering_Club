<div align="center">

<img src="public/brand/Laplace-Principal.svg" alt="Laplace Engineering Club" width="360">

### Plataforma de reservas por diária para laboratório compartilhado de engenharia

[![Produção](https://img.shields.io/badge/produção-laplaceengineeringclub.vercel.app-D8A171?style=flat-square&logo=vercel&logoColor=white)](https://laplaceengineeringclub.vercel.app)
![Status](https://img.shields.io/badge/status-demonstração-195966?style=flat-square)
![Testes](https://img.shields.io/badge/testes-76%20aprovados-2EAD33?style=flat-square)
![Idioma](https://img.shields.io/badge/idioma-pt--BR-0A1B2C?style=flat-square)

![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19.3-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-Radix-000000?style=for-the-badge&logo=shadcnui&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%C2%B7%20Firestore-DD2C00?style=for-the-badge&logo=firebase&logoColor=white)
![Google Cloud](https://img.shields.io/badge/Google%20Cloud-Workload%20Identity-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-gru1-000000?style=for-the-badge&logo=vercel&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4.6-3E67B1?style=for-the-badge&logo=zod&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5.1-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-1.66-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)
![ESLint](https://img.shields.io/badge/ESLint-9-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)

</div>

---

## Sumário

- [Visão geral](#visão-geral)
- [Funcionalidades](#funcionalidades)
- [Tabela de preços](#tabela-de-preços)
- [Tecnologias](#tecnologias)
- [Arquitetura](#arquitetura)
- [Modelo de dados (Firestore)](#modelo-de-dados-firestore)
- [Execução local](#execução-local)
- [Qualidade e testes](#qualidade-e-testes)
- [Roteiro de demonstração](#roteiro-de-demonstração)
- [Publicação e segurança](#publicação-e-segurança)
- [Documentação](#documentação)
- [Aviso](#aviso)

## Visão geral

A **Laplace Engineering Club** é um laboratório de elétrica e eletrônica com estações de projeto, alugado por diária. Esta plataforma cobre a operação de ponta a ponta:

- **Cliente:** compara as diárias, consulta estações e instrumentos livres numa data, cria a conta, bloqueia a vaga por alguns minutos, paga com Pix ou cartão e recebe o recibo.
- **Recepção:** confere os equipamentos, registra entrada e saída e abre manutenções.
- **Financeiro:** acompanha cobranças, eventos do provedor de pagamento, conciliação, estornos e cenários de viabilidade.

| Início | Disponibilidade |
|---|---|
| <img src="docs/evidencias/inicio-1440.png" alt="Página inicial" width="420"> | <img src="docs/evidencias/disponibilidade-1440.png" alt="Disponibilidade" width="420"> |

## Funcionalidades

A plataforma tem uma área pública e um painel interno. O painel mostra a cada papel só o que ele pode usar, e o servidor confere o papel de novo em cada página e ação.

| Área | Quem usa | Capacidades |
|---|---|---|
| **Site e conta** | Público e clientes | Diárias, disponibilidade por data e instrumento, cadastro com e-mail e senha ou Google, verificação de e-mail e recuperação de acesso |
| **Reservas** | Clientes | Bloqueio temporário, pagamento com Pix ou cartão, upgrade pagando só a diferença, cancelamento pela política aceita e recibo |
| **Visão geral** | Administração | O dia do laboratório (ocupação, confirmadas, em uso, manutenção), receita e a receber do mês, próximos 7 dias e últimas ações |
| **Reservas (admin)** | Administração | Busca por período, situação, código, cliente, e-mail ou estação |
| **Pessoas e papéis** | Administração | Clientes e equipe, e-mail confirmado, número de reservas e troca de papel registrada (ninguém muda o próprio papel) |
| **Preços e custos** | Administração | Tabelas de preço versionadas com data de início (reservas mantêm a tabela com que foram feitas) e parâmetros de custo do faturamento |
| **Registro de ações** | Administração | Quem fez o quê e quando, com filtro por ação e destaque das ações sensíveis |
| **Passe de entrada** | Cliente e recepção | A reserva confirmada gera um QR code; na recepção, a leitura pela câmera confere data, pagamento e equipamentos e libera a estação num passo só |
| **Assinatura VIP** | Cliente | Mensal ou anual: diárias inclusas por ciclo, desconto além delas, agenda de 90 dias e escolha entre usar o crédito ou pagar com desconto |
| **Assinaturas VIP (admin)** | Administração | Vagas ocupadas, receita mensal recorrente e vigência de cada assinatura |
| **Equipamentos monitorados** | Administração | Cadastro de workstations, impressora 3D e nobreak com chave própria por equipamento (mostrada uma vez, guardada como hash) e troca de chave |
| **Painel técnico** | Recepção e administração | Atualiza a cada 15 s. Workstations: CPU, GPU, temperaturas, memória, disco, tempo ligada, instalação e última atualização do Windows. Impressora 3D: estado, início, agora, tempo restante, previsão de término, camadas, temperaturas, filamento no rolo, umidade e temperatura do filamento, gasto e previsão até o fim em g/kg e %. Nobreak: queda de energia, bateria, carregando, autonomia, tensões e carga. Alertas e eventos recentes |
| **Operação** | Recepção | Agenda do dia, conferência de equipamentos, entrada e saída, manutenção com aviso às reservas afetadas |
| **Faturamento e margem** | Financeiro | Receita bruta, impostos, taxas por forma de pagamento, custo variável, custo fixo rateado, margem e resultado, receita por dia e por diária, com períodos prontos |
| **Cobranças e conciliação** | Financeiro | Cobranças e eventos do provedor, conciliação, estornos e exportação CSV |
| **Cenários** | Financeiro | Simulador de viabilidade com os custos de `docs/CUSTOS.md` |
| **Impressão 3D** | Público | Orçamento por preparo, massa e tempo de máquina |

## Tabela de preços

Tabela vigente **v4 · execução e testes · dez/2026**, calculada em [`docs/CUSTOS.md`](docs/CUSTOS.md) com custos pesquisados, 60% de ocupação e 15% de margem.

| Diária | Inclui | Preço |
|---|---|---|
| **Projeto** | Workstation Dell Pro Max Tower T2 e monitor Dell UltraSharp 52, com KiCad, FreeCAD, LTspice, Python e Arduino IDE | R$ 369 |
| **Execução e Testes** | Tudo de Projeto numa bancada completa: osciloscópio de 4 canais, gerador de funções, fonte, multímetro, medidor LCR, analisador lógico, estação de solda e de ar quente, microscópio, transformador isolador, extrator de fumaça, ferramentas, acessórios e insumos | R$ 439 |
| **Impressão 3D** | Preparo R$ 12, material R$ 0,20/g e máquina R$ 3,50/h | sob orçamento |

| Assinatura VIP | Inclui | Preço |
|---|---|---|
| **VIP Mensal** | 6 diárias por mês em qualquer plano, 15% de desconto além delas, agenda de 90 dias | R$ 2.190/mês |
| **VIP Anual** | O mesmo, com 20% de desconto além das inclusas; 12 meses pelo preço de 10 | R$ 21.900/ano |

Créditos não acumulam entre ciclos e voltam se a diária for cancelada até 24 horas antes. São 8 vagas VIP.

## Tecnologias

| Camada | Escolha |
|---|---|
| Aplicação | Next.js 16 (App Router e Server Actions), React 19, TypeScript estrito |
| Interface | Tailwind CSS 4, componentes no padrão shadcn/ui sobre Radix, ícones Lucide, design system próprio da marca |
| Dados e identidade | Cloud Firestore e Firebase Authentication, acessados só pelo servidor via Admin SDK |
| Validação | Zod em todas as entradas de formulário e de webhook |
| Infraestrutura | Vercel (região São Paulo) com Workload Identity Federation no Google Cloud, sem chave privada |
| Qualidade | Vitest (unitários e integração no emulador), Playwright, ESLint |

## Arquitetura

```
src/domain      regras puras: dinheiro em centavos, planos, preço e upgrade, datas comerciais, viabilidade, relatório financeiro, máquinas de estado
src/server      serviços com Firestore/Auth: catálogo, reservas, pagamentos, upgrades, operação, financeiro, administração, sessão, varredura
src/app         páginas e Server Actions (pt-BR); (painel) agrupa admin, operação e financeiro com a navegação lateral
                /api/webhooks/pagamentos recebe eventos do provedor
tests/unit      regras de domínio
tests/db        integração no emulador: concorrência, ciclo de vida, isolamento, regras do Firestore
```

Decisões principais:

- **Garantia contra reserva dupla.** Cada recurso tem um documento de trava por dia, `allocations/{recurso}__{data}`. A transação lê todas as travas candidatas e só grava se continuarem livres. Na disputa, o Firestore refaz a transação perdedora, que encontra o recurso ocupado. Não há gravação pela metade.
- **Bloqueio com prazo.** A trava guarda `expiresAt`, e travas vencidas não ocupam recurso. A varredura (`releaseExpiredHolds`) marca a reserva como expirada e encerra as cobranças pendentes. Ela roda antes de leituras e, localmente, a cada minuto pelo `instrumentation.ts`.
- **Pagamento.** Só o webhook com assinatura válida muda o estado de uma cobrança. Há idempotência pelo id do evento (`paymentEvents/{provedor}__{evento}`) e pelo estado atual. Valor divergente e pagamento fora do prazo viram casos de conciliação, nunca confirmação.
- **Identidade.** A senha fica no Firebase Auth. O servidor troca o token por um cookie de sessão httpOnly (5 dias) e lê o papel no perfil do Firestore. Sair revoga os tokens da conta. Os links de verificação e de redefinição são tokens de uso único guardados só como hash.
- **Estados.** Reserva, cobrança e visita só mudam por transições permitidas (`assertTransition`), substituindo os gatilhos do protótipo relacional (o SQL antigo está em `docs/legado-postgres`).

## Modelo de dados (Firestore)

```mermaid
erDiagram
  users ||--o{ bookings : "faz"
  resources ||--o{ allocations : "travado em"
  bookings ||--o{ allocations : "segura"
  bookings ||--o{ charges : "cobra"
  bookings ||--o{ upgrades : "sobe de plano"
  upgrades ||--o| charges : "adicional"
  charges ||--o{ paymentEvents : "recebe"
  charges ||--o{ reconciliationCases : "abre"
  charges ||--o{ refunds : "estorna"
  resources ||--o{ maintenance : "fica em"
  maintenance ||--o{ bookingAlerts : "avisa"
  bookings ||--o{ bookingAlerts : "recebe"
  plans ||--o{ bookings : "define"
  priceVersions ||--o{ bookings : "congela o preço"
  policies ||--o{ bookings : "aceita"
  users ||--o{ customerDays : "uma diária por dia"

  users { string uid PK; string email; string fullName; string role; bool emailVerified }
  resources { string code PK; string type; int maxTier; bool isStation; bool active }
  bookings { string id PK; string code; string customerId FK; string stationCode FK; string date; string plan; int baseAmount; string status; int holdExpiresAt; array resources; map visit }
  allocations { string id PK "recurso__data"; string bookingId FK; string upgradeId; string status; int expiresAt }
  charges { string id PK "id do provedor"; string bookingId FK; string purpose; string method; int amount; string status }
  paymentEvents { string id PK "provedor__evento"; string chargeId FK; string type; string outcome; string payload }
  upgrades { string id PK "up_chave"; string bookingId FK; string toPlan; int credit; int additional; string status }
  reconciliationCases { string id PK "cobranca__motivo"; string chargeId FK; string reason; string status }
  refunds { string id PK; string chargeId FK; int amount; string status }
  maintenance { string id PK; string resourceCode FK; string startsOn; string endsOn; int closedAt }
  bookingAlerts { string id PK; string bookingId FK; string maintenanceId FK; string message }
  plans { string code PK; int tier; array requirements }
  priceVersions { string id PK; int validFrom; map prices }
  policies { string id PK; int fullRefundHoursBefore }
  customerDays { string id PK "uid__data"; string bookingId FK }
```

Valores em centavos inteiros; datas comerciais como `AAAA-MM-DD` no fuso America/Sao_Paulo; instantes em milissegundos.

## Execução local

**Pré-requisitos:** Node.js 24, Firebase CLI e Java 21 (para os emuladores). Nenhum serviço remoto é usado.

```powershell
npm install
copy .env.example .env.local   # gere um PAYMENT_WEBHOOK_SECRET aleatório
npm run emulators              # Auth 9099, Firestore 8080, interface 4000 (deixe aberto)
npm run db:seed                # dados sintéticos no emulador
npm run dev                    # http://localhost:3100
```

Contas sintéticas, só no emulador, todas com a senha `laplace-demo-2026`:

| Papel | E-mail |
|---|---|
| Cliente | `ana@demo.laplace.test`, `bruno@demo.laplace.test` |
| Recepção | `recepcao@demo.laplace.test` |
| Financeiro | `financeiro@demo.laplace.test` |
| Administração | `admin@demo.laplace.test` |

## Qualidade e testes

```powershell
npm run typecheck   # TypeScript estrito
npm run lint        # ESLint
npm test            # 76 testes; precisa dos emuladores de pé (projeto demo-laplace-test)
npm run build       # build de produção
```

Os testes de integração cobrem concorrência na reserva, ciclo de vida do pagamento, upgrades, cancelamento, isolamento entre clientes, regras do Firestore, entrada com Google, permissões do painel de administração, versões de preço e o relatório de faturamento.

## Roteiro de demonstração

1. **Início** (`/`): compare as duas diárias (R$ 369 e R$ 439, tabela v4 calculada em `docs/CUSTOS.md`), veja o upgrade 369 → +70 = 439, o que tem em cada bancada, o VIP e os preços de impressão 3D.
1. **Entrada por QR** (`/operacao/entrada`, recepção): leia o passe que aparece na página da reserva confirmada; a entrada é registrada e a estação liberada.
1. **VIP** (`/vip`): assine o VIP Mensal ou Anual, aprove o pagamento no simulador e reserve uma diária de Execução e Testes com crédito: a reserva já nasce confirmada, sem cobrança.
2. **Disponibilidade**: filtre por "Osciloscópio". Só aparecem as bancadas, que têm instrumentos próprios; a BC-03 está em manutenção hoje.
3. Clique em **Reservar** sem estar logado: a entrada guarda a seleção e devolve você para a revisão. Entre como Ana.
4. Na revisão, tente bloquear sem aceitar a política (o erro aparece no campo). Aceite e bloqueie: começa a contagem de 10 minutos.
5. **Gere a cobrança Pix** e use o **simulador do provedor**: teste *Recusar*, gere outra, *Aprovar*. A reserva só confirma pelo evento assinado. *Reenviar último evento* mostra a idempotência.
6. Em outra reserva, clique em **Antecipar fim do bloqueio** e depois em **Simular pagamento tardio**: a vaga não volta, e a cobrança vai para conciliação.
7. Numa reserva confirmada, faça **upgrade**: paga-se só a diferença com o preço da tabela da reserva.
8. Entre como **recepção**: na agenda de hoje, confira equipamentos, registre entrada e saída. Em *Equipamentos e manutenção*, abra uma manutenção numa bancada e veja o aviso chegar à reserva afetada.
9. Entre como **financeiro**: totais por situação, conciliação com *Solicitar estorno* e *Simular confirmação*, exportação CSV e o simulador de viabilidade (5 estações, 66 diárias a 60% de ocupação, custos de `docs/CUSTOS.md`).

## Publicação e segurança

Produção em **[laplaceengineeringclub.vercel.app](https://laplaceengineeringclub.vercel.app)**, com o projeto Firebase `laplace-engineering-club` (Firestore em `southamerica-east1`).

- **Sem chave privada.** A Vercel troca o token OIDC de cada requisição por um token curto da conta de serviço `laplace-app`, por Workload Identity Federation. A troca é aceita só para este projeto e para o ambiente de produção. A conta tem apenas `datastore.user` e `firebaseauth.admin`.
- **Banco fechado ao navegador.** As regras do Firestore negam qualquer acesso direto. Toda leitura e gravação passa pelo servidor.
- **E-mails da conta pelo Firebase.** Confirmação de e-mail e redefinição de senha. A caixa simulada e as contas de demonstração existem só no emulador.
- **Pagamentos simulados** (`DEMO_MODE=true`): nenhum valor é cobrado.
- **Variáveis de produção:** `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `GCP_PROJECT_NUMBER`, `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID`, `GCP_SERVICE_ACCOUNT_EMAIL`, `PAYMENT_WEBHOOK_SECRET` (sensível), `APP_URL`, `DEMO_MODE` e `NEXT_PUBLIC_FIREBASE_*`. Nenhum valor fica no repositório.
- **Scripts administrativos:** `scripts/seed-catalogo.ts` (catálogo) e `scripts/definir-papel.ts` (papéis internos) usam o token do `gcloud` de quem executa.

Para publicar uma nova versão: `vercel deploy --prod`.

## Documentação

| Documento | Conteúdo |
|---|---|
| [`docs/CUSTOS.md`](docs/CUSTOS.md) | Investimento, custos fixos e variáveis, cálculo das diárias e fontes |
| [`docs/PROGRESSO.md`](docs/PROGRESSO.md) | O que está verificado, simulado e pendente |
| [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) | Paleta, tipografia e componentes da marca |
| [`docs/legado-postgres`](docs/legado-postgres) | Protótipo relacional anterior, mantido como referência |

## Aviso

Ambiente de demonstração com dados sintéticos. O espaço físico ainda não está em operação, e não há clientes, parcerias ou resultados comerciais reais. Programas licenciados (AutoCAD, Revit) não são anunciados.

<div align="center">

© 2026 Laplace Engineering Club. Todos os direitos reservados.

</div>

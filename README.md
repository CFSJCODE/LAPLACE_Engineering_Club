# Laplace Engineering Club

Laboratório de engenharia por diária: o cliente compara três diárias, vê as estações e instrumentos livres numa data, cria conta, bloqueia a vaga por alguns minutos, paga com Pix ou cartão e recebe recibo. A recepção confere equipamentos, registra entrada e saída e abre manutenções. O financeiro acompanha cobranças, eventos do provedor, conciliação, estornos e cenários de viabilidade.

> **Ambiente de demonstração.** Dados sintéticos, pagamentos e e-mails simulados, nenhum valor cobrado. O espaço físico, clientes e resultados comerciais não existem. Programas licenciados (AutoCAD, Revit) não são anunciados.

## Pilha

- Next.js 16 (App Router, Server Actions), React 19, TypeScript estrito, Tailwind v4 e componentes no padrão shadcn/ui.
- Firebase Auth e Cloud Firestore, acessados só pelo servidor via Admin SDK. As regras do Firestore negam qualquer leitura ou gravação direta do navegador.
- Provedor de pagamento simulado com webhook assinado (HMAC), atrás de uma interface pronta para um provedor real.
- Vitest (unitários e integração contra o emulador) e Playwright com o Edge instalado para as capturas.

## Rodar localmente

Pré-requisitos: Node 22+, Firebase CLI e Java 21 (para os emuladores). Nada remoto é usado.

```powershell
npm install
copy .env.example .env.local   # gere um PAYMENT_WEBHOOK_SECRET aleatório
npm run emulators              # Auth 9099, Firestore 8080, interface 4000 (deixe aberto)
npm run db:seed                # dados sintéticos no emulador
npm run dev                    # http://localhost:3100
```

Contas de teste (todas com a senha `laplace-demo-2026`): `ana@demo.laplace.test` e `bruno@demo.laplace.test` (clientes), `recepcao@demo.laplace.test` (operação), `financeiro@demo.laplace.test`, `admin@demo.laplace.test`.

Verificações:

```powershell
npm run typecheck
npm run lint
npm test          # precisa dos emuladores de pé; usa o projeto separado demo-laplace-test
npm run build
```

A porta 3100 foi escolhida porque a 3000 está ocupada por outro serviço nesta máquina.

## Demonstração em dois minutos

1. **Início** (`/`): compare as três diárias (R$ 369, R$ 389, R$ 409, tabela v2 calculada em `docs/CUSTOS.md`), veja o exemplo de upgrade 369 → +20 → +20 = 409 e os preços de impressão 3D.
2. **Disponibilidade**: filtre por "Osciloscópio". Só aparecem estações que comportam Instrumentação; o MIC-02 está em manutenção, então sobra um microscópio.
3. Clique em **Reservar** sem estar logado: a entrada guarda a seleção e devolve você para a revisão. Entre como Ana.
4. Na revisão, tente bloquear sem aceitar a política (o erro aparece no campo). Aceite e bloqueie: começa a contagem de 10 minutos.
5. **Gere a cobrança Pix** e use o **simulador do provedor**: teste *Recusar*, gere outra, *Aprovar*. A reserva só confirma pelo evento assinado. *Reenviar último evento* mostra a idempotência.
6. Em outra reserva, clique em **Antecipar fim do bloqueio** e depois em **Simular pagamento tardio**: a vaga não volta, e a cobrança vai para conciliação.
7. Numa reserva confirmada, faça **upgrade**: paga-se só a diferença com o preço da tabela da reserva.
8. Entre como **recepção**: na agenda de hoje, confira equipamentos, registre entrada e saída. Em *Equipamentos e manutenção*, abra uma manutenção no OSC-01 e veja o aviso chegar à reserva afetada.
9. Entre como **financeiro**: totais por situação, conciliação com *Solicitar estorno* e *Simular confirmação*, exportação CSV e o simulador de viabilidade (176 diárias, 56,8% de ocupação, resultado zero).

## Arquitetura

```
src/domain      regras puras: dinheiro em centavos, planos, preço e upgrade, datas comerciais, viabilidade, máquinas de estado
src/server      serviços com Firestore/Auth: catálogo, reservas, pagamentos, upgrades, operação, financeiro, sessão, varredura
src/app         páginas e Server Actions (pt-BR); /api/webhooks/pagamentos recebe eventos do provedor
tests/unit      regras de domínio
tests/db        integração no emulador: concorrência, ciclo de vida, isolamento, regras do Firestore
```

Decisões principais:

- **Garantia contra reserva dupla.** Cada recurso tem um documento de trava por dia, `allocations/{recurso}__{data}`. A transação lê todas as travas candidatas e só grava se continuarem livres. Na disputa, o Firestore refaz a transação perdedora, que encontra o recurso ocupado. Não há gravação pela metade.
- **Bloqueio com prazo.** A trava guarda `expiresAt`, e travas vencidas não ocupam recurso. A varredura (`releaseExpiredHolds`) marca a reserva como expirada e encerra as cobranças pendentes. Ela roda antes de leituras e a cada minuto pelo `instrumentation.ts`. Na Vercel, pode ser agendada por Vercel Schedules.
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

## Publicação

No ar em **https://laplaceengineeringclub.vercel.app** (Vercel, região São Paulo `gru1`), com o projeto Firebase `laplace-engineering-club` (Firestore em `southamerica-east1`).

- **Sem chave privada.** A Vercel troca o token OIDC de cada requisição por um token curto da conta de serviço `laplace-app` (Workload Identity Federation: pool e provedor `vercel`, aceitos só para o projeto `laplaceengineeringclub`, ambiente de produção). A conta de serviço tem apenas `datastore.user` e `firebaseauth.admin`.
- **E-mails reais pelo Firebase.** Confirmação de e-mail e redefinição de senha são enviadas pelo próprio Firebase ao dono do endereço. A caixa simulada e as contas de demonstração existem só no emulador local.
- **Entrar com Google** ativo (o servidor confere o token do Google e abre a mesma sessão httpOnly).
- **Pagamentos continuam simulados** (`DEMO_MODE=true`): nenhum valor é cobrado.
- Catálogo carregado com `scripts/seed-catalogo.ts`; papéis internos definidos com `scripts/definir-papel.ts` (ambos usam o token do `gcloud` de quem roda, sem chave).
- Variáveis de produção na Vercel: `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `GCP_PROJECT_NUMBER`, `GCP_WORKLOAD_IDENTITY_POOL_ID`, `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID`, `GCP_SERVICE_ACCOUNT_EMAIL`, `PAYMENT_WEBHOOK_SECRET` (sensível), `APP_URL`, `DEMO_MODE`, `NEXT_PUBLIC_FIREBASE_*`.

Para publicar de novo: `vercel deploy --prod`.

Ver `docs/PROGRESSO.md` para o que está verificado, simulado e pendente.

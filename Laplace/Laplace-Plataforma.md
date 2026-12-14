# Laplace Engineering Club

**A engenharia se encontra na bancada.**

Documento de produto • Proposta para portfólio • Belo Horizonte, MG • 14 de dezembro de 2026

**Concepção de Cláudio Francisco Dos Santos Júnior.** Esta versão descreve o produto a construir. As telas são estudos visuais e os preços são exemplos para pesquisa. Nenhuma operação comercial, parceria ou integração está ativa.

## 1. Proposta de negócio

A Laplace reúne um laboratório compartilhado de elétrica e eletrônica, estações de projeto e uma rede profissional. Quem precisa testar uma placa ou modelar uma peça escolhe uma estação, verifica a disponibilidade dos equipamentos e reserva por diária. Ao longo da visita, pode ampliar o conjunto de instrumentos pagando a diferença. O clube oferece componentes em pequenas quantidades, impressão 3D e corte a laser sob orçamento.

**A promessa da reserva é encontrar o equipamento certo, funcionando, na data escolhida.** A equipe começa com profissionais independentes, estudantes com projetos práticos e pequenas empresas de eletrônica e sistemas embarcados. A expansão para equipes de arquitetura e engenharia civil depende da demanda e do licenciamento das ferramentas de projeto.

A receita principal vem das diárias. Componentes recebem um pequeno acréscimo sobre o custo de reposição. A fabricação gera pedidos separados. Uma oficina parceira pode executar os primeiros serviços de impressão e corte após validação técnica e comercial. A equipe acompanha o custo de atendimento, a margem por estação e os retornos antes de lançar mensalidades.

## 2. Como apresentar no site

**Título**  
Seu projeto começa nesta bancada.

**Texto de abertura**  
Reserve uma estação por um dia, com os instrumentos que seu projeto exige. Escolha entre modelagem, montagem eletrônica e análise de sinais. Se precisar de mais recursos, confira a disponibilidade e pague apenas a diferença.

**Ação principal**  
Ver disponibilidade

**Ação secundária**  
Comparar diárias

**Convite ao clube**  
Qual é o próximo teste do seu projeto? Na Mesa de Projeto, você mostra o que já fez e encontra profissionais que podem contribuir com a próxima etapa.

Em uma página de pré-lançamento, trocar o botão principal por **Registrar interesse**. Pedir equipamento, data pretendida e contato. Distinguir uma manifestação de interesse de uma reserva confirmada.

## 3. Navegação e permissões

| Área | Pessoa | Ações centrais |
| --- | --- | --- |
| Site | Visitante | Comparar diárias, pesquisar instrumento e data, ver condições de uso, conhecer a fabricação e os encontros. |
| Conta | Cliente | Criar conta, verificar e-mail, entrar com senha, recuperar acesso, configurar privacidade e encerrar sessão. |
| Reservas | Cliente | Escolher data, consultar estações disponíveis, pagar, acompanhar confirmação, remarcar ou cancelar conforme as condições aceitas. |
| Minha visita | Cliente | Conferir instrumentos, solicitar upgrade, aprovar consumo, consultar extrato e comprovantes. |
| Fabricação | Cliente e responsável técnico | Enviar arquivo privado, indicar material e quantidade, trocar orçamento, aprovar versão e prazo, acompanhar produção e retirada. |
| Clube | Membro participante | Listar competências, sinalizar interesse em ajuda, aceitar contato e se inscrever na Mesa de Projeto. |
| Operação | Recepção e técnico | Fazer entrada e saída, conferir habilitações, preparar instrumentos, lançar retiradas e bloquear equipamentos. |
| Financeiro | Analista autorizado | Conciliar pagamentos e repasses, acompanhar custos, estornos e pendências, exportar movimentações. |
| Administração | Gestor | Configurar horários, estações, inventário, planos, preços, permissões, política de cancelamento e histórico de alterações. |

Cada pessoa acessa apenas os dados necessários à função. O cadastro comum não concede privilégios administrativos. O diretório é opcional, exige aceite para compartilhar contatos e não publica arquivos, agenda individual ou histórico financeiro.

## 4. Regras que distinguem a Laplace

### Disponibilidade e reserva

- O catálogo informa se cada estação conta com o instrumento, acessório e programa solicitado. Considerar equipamento em manutenção, bloqueios, calendário de atendimento e pré-requisitos.
- A reserva ocupa uma estação física durante o expediente da data local. Usar o fuso `America/Sao_Paulo`. A tela das 9h às 18h é ilustrativa.
- Se o cliente escolheu um osciloscópio, segurar o aparelho e a estação em uma única transação. Propor bloqueio de dez minutos com contagem visível, prazo configurável e liberação ao vencer.
- O checkout mostra data, recursos, valor, requisitos, política de cancelamento e versão das condições aceitas. O servidor confirma o pagamento a partir do provedor e só então confirma a reserva.
- A recepção verifica itens e autorização de uso antes de iniciar a visita. Registrar devolução, consumo aceito e incidentes ao encerrar. Uma indisponibilidade posterior à confirmação exige avisar a equipe, oferecer alternativa equivalente e documentar a escolha do cliente.

### Preço da visita

| Categoria avulsa | Inclui | Hipótese |
| --- | --- | ---: |
| Projeto | Estação de trabalho, monitor e catálogo de software autorizado. | R$ 69 |
| Bancada | Projeto, ferramentas, ferro de solda, fonte de bancada e multímetro. | R$ 109 |
| Instrumentação | Bancada, osciloscópio e microscópio. | R$ 159 |

Guardar uma cópia da tabela vigente na reserva. Em centavos, calcular `adicional = máximo(0, preço do nível de destino − créditos de diária já reconhecidos na visita)`. Os créditos excluem peças e fabricação. Reservar os instrumentos adicionais antes da cobrança. Ativar o novo nível após confirmação, preservando o original se a transação falhar.

**Teste de referência**  
Projeto por R$ 69, acréscimo de R$ 40 para Bancada e mais R$ 50 para Instrumentação. A diária fecha em R$ 159. Com R$ 11 em componentes e R$ 38 de impressão, o total chega a R$ 208. Se apenas os R$ 69 iniciais foram quitados, o saldo é R$ 139. Se os upgrades também foram pagos, o saldo cai para R$ 49. O extrato deve distinguir total da visita, pagamentos e saldo.

### Estoque, fabricação e pacotes

- **Insumos.** Cadastrar unidade, quantidade, custo de reposição, acréscimo e preço arredondado. Para peças de baixo valor, vender lotes. Registrar aceite e baixar estoque uma única vez. O acréscimo ilustrativo de 10% sobre o custo equivale a cerca de 9,1% do preço de venda antes dos demais custos.
- **Impressão 3D.** Calcular preparo, massa prevista, tempo de máquina e eventual acabamento explicitado. Exemplo de R$ 8 + 60 g × R$ 0,30 + 60 min × R$ 0,20 = R$ 38.
- **Corte a laser.** Considerar preparação, material, tempo e acabamento. Registrar a versão do arquivo e validade da cotação. Uma revisão de preço ou especificação exige nova aprovação. Aceitar apenas pedidos compatíveis com os procedimentos técnicos do operador.
- **Pacote individual futuro.** Quatro créditos mensais de uma categoria. Cada crédito cobre uma visita daquela categoria. Testar upgrade pela diferença das tarifas de tabela, sem retirar um segundo crédito.
- **Equipes.** Depois do piloto, estudar saldo compartilhado, limite por usuário, responsável pela compra e extrato consolidado. Definir validade e regras de devolução antes de vender créditos.

## 5. Construção recomendada

Começar com uma aplicação modular em Next.js e TypeScript. Usar PostgreSQL para garantir consistência das reservas e dos lançamentos. Supabase é uma opção para autenticação, banco e armazenamento privado. Integrar um provedor com Pix e cartão em ambiente de testes. A escolha final depende das condições de contratação e dos recursos necessários ao piloto.

| Dados | Invariante a demonstrar |
| --- | --- |
| Perfis, funções e habilitações | O servidor valida as permissões em cada operação. A interface só exibe o que a pessoa pode fazer. |
| Estações, ativos, kits e bloqueios | Uma estação e cada instrumento exclusivo têm, no máximo, uma alocação ativa por dia. O banco deve impedir a duplicação mesmo sob concorrência. |
| Reservas, alocações e visitas | Reserva, pagamento e visita mantêm estados separados. Uma cobrança tardia não reabre uma alocação vencida. |
| Tabela de preços e itens da visita | Preços versionados em centavos. A troca de nível gera somente o adicional e uma referência à reserva. |
| Pedidos, pagamentos e estornos | Associar evento externo, cobrança, valor e moeda. Verificar assinatura e unicidade. Repetir o mesmo evento não altera o caixa. |
| Estoque e fabricação | Toda movimentação tem responsável e origem. O pedido registra o arquivo e a cotação aprovados. |
| Diretório e conexões | Adesão revogável e contato mediante aceite. Arquivos de fabricação e dados de cobrança não entram na busca pública. |

**Cuidados de operação.** Ativar autenticação em duas etapas para acessos privilegiados. Conceder acesso a arquivos por tempo limitado. Manter dados de cartão no provedor. Evitar dados sensíveis em registros técnicos, registrar mudanças críticas e testar restauração de backups. Antes da abertura, definir retenção e exclusão dos arquivos e limpeza das estações após cada sessão.

### Indicadores

- **Ocupação comercial** = diárias vendidas e válidas ÷ diárias efetivamente ofertadas. Exibir também quantas vagas foram removidas por manutenção e quantas reservas viraram visitas.
- **Contribuição média** = receita líquida de descontos e estornos das diárias menos seus custos variáveis, dividida pelas diárias correspondentes. Apurar componentes e fabricação separadamente.
- **Equilíbrio** = custos fixos mensais ÷ contribuição média positiva, arredondando para cima. Se a contribuição for zero ou negativa, sinalizar inviabilidade com os preços atuais. Se o resultado superar a capacidade, revisar custos, preços ou oferta.
- **Fluxo financeiro** distingue faturamento, recebido, a receber, taxas, repasses e estornos. Um pagamento confirmado e um repasse bancário são eventos diferentes.
- **Retorno** = clientes da primeira visita que voltaram em até 30 dias ÷ clientes com janela completa de 30 dias. Medir também quantas apresentações entre membros levaram a uma colaboração relatada.

## 6. Demonstração de portfólio

| Etapa | Entrega verificável |
| --- | --- |
| 1. Catálogo e conta | Um visitante encontra uma estação pelo instrumento, cria uma conta e recupera a senha. Um cliente não acessa a visita de outro. |
| 2. Agenda | Duas sessões tentam reservar o mesmo osciloscópio. Uma obtém a vaga e a outra recebe opções de data. Reservas vencidas liberam os itens. |
| 3. Checkout de teste | Pagamento aprovado confirma uma reserva. Um aviso repetido não duplica lançamentos. Um Pix tardio abre uma pendência de conciliação. |
| 4. Operação | A recepção faz a entrada, confirma um upgrade e fecha o extrato de R$ 208. Um equipamento em manutenção some da agenda disponível. |
| 5. Gestão | O gestor visualiza a capacidade e o financeiro concilia o período. O valor recebido, acrescido do saldo em aberto, corresponde ao faturado no exemplo sem estornos. |
| 6. Clube | Duas pessoas aceitam uma conexão. Um terceiro usuário não vê os contatos nem os arquivos do projeto. |

Publicar no portfólio com o rótulo **projeto conceitual** enquanto houver apenas estudos visuais. Ao implementar, gravar uma demonstração de dois minutos com dados sintéticos, explicar uma decisão de banco de dados e documentar o teste de concorrência. Apresentar métricas de mercado somente após medi-las.

## 7. Questões para validar com os primeiros usuários

1. Qual foi a última vez em que um projeto parou por falta de equipamento? Como você resolveu e quanto custou?
2. Que instrumento, acessório ou programa precisa estar garantido para valer o deslocamento?
3. Para qual tarefa concreta você reservaria uma das diárias? Que dia escolheria?
4. Preferiria chegar com seus componentes ou comprar pequenas quantidades no local?
5. O que você aceitaria compartilhar com outros membros e o que precisa ficar confidencial?

## Referências para a implantação

- [INPI — busca e registro de marcas](https://www.gov.br/inpi/pt-br/servicos/marcas/guia-basico) e [exemplo de uso do nome Laplace no setor elétrico brasileiro](https://laplaceconsultoria.com.br/sobre-nos/). A disponibilidade da marca e dos domínios precisa ser verificada.
- [Autodesk — termos gerais](https://www.autodesk.com/company/terms-of-use/br/general-terms). Verificar autorização para terceiros antes de prometer AutoCAD ou Revit na diária.
- [ANPD — segurança da informação para agentes de pequeno porte](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte).
- [Stripe — tratamento de eventos de pagamento](https://docs.stripe.com/webhooks). Referência de implementação. O provedor do projeto ainda será escolhido.


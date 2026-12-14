# Prompt: LAPLACE Engineering Club — Design System & Implementation

## Contexto de Negócio

A **LAPLACE Engineering Club** é uma plataforma de gestão de laboratórios compartilhados com modelo **Pay-per-Use**, direcionada a engenheiros, makers, startups e pesquisadores. A identidade corporativa é sofisticada, tecnológica e colaborativa.

**Marca**: LAPLACE Engineering Club  
**Slogan**: A engenharia se encontra na bancada  
**Arquitetura**: Next.js + TypeScript + Supabase + PostgreSQL  
**Escopo**: Plataforma completa com 6 módulos (site, cliente, agendamento, club, admin, financeiro)

---

## Identidade Visual Corporativa

### Paleta de Cores (Obrigatória)

| Cor | Código | Uso | Descrição |
|---|---|---|---|
| **Azul Corporativo** | `#1a2a4a` | Base, fundo, sidebars | Sofisticado, tecnológico, corporativo |
| **Cobre Premium** | `#b8860b` | CTA, destaques, borders | Luxo, engenharia de precisão |
| **Marfim** | `#f5f1e8` | Texto, backgrounds claros | Legibilidade, elegância |
| **Turquesa** | `#17b4a8` | Accent secundário, feedback positivo | Energia, inovação, confiança |
| **Cinza Neutro** | `#6b7280` | Textos secundários, borders leves | Hierarquia de informação |

### Tipografia (Referência)

- **Headlines (H1–H3)**: Space Grotesk (bold, geometric, tech-forward)
- **Body & UI**: Manrope (legível, moderna, neutra)
- **Code/Data**: IBM Plex Mono (técnico, monoespacial)

### Sensibilidade Corporativa + Tecnologia

- Glassmorphism aplicado **com moderação** em elementos flutuantes (cards de agendamento, overlays de formulário)
- Motion suave (200–400ms, cubic-bezier) em transições de estado
- Contraste WCAG 4.5:1 (texto) / 3:1 (UI) obrigatório
- Responsividade a partir de 320px (mobile)
- Dark mode alinhado à paleta (Azul Corporativo como base)

---

## Conceitos de Design a Implementar

### 1. Hierarquia de Informação (60/30/10)

- **60%**: Azul Corporativo #1a2a4a (fundo, sidebars, backgrounds)
- **30%**: Marfim #f5f1e8 (texto, superfícies neutras)
- **10%**: Cobre + Turquesa (CTA, alertas, destaque crítico)

**Aplicação prática:**
- Buttons primários: Cobre com texto Marfim
- Buttons secundários: Turquesa com texto Azul Corporativo
- Status positivo: Turquesa, Status crítico: Cobre
- Backgrounds: Azul Corporativo (dark) ou Marfim (light)

### 2. Glassmorphism para Fluidez

Usar **apenas em**:
- Cards de agendamento (reserva de bancadas)
- Overlays de formulário
- Tooltips de equipamentos
- Modais flutuantes

**Valores técnicos:**
```css
backdrop-filter: blur(16px);
background: rgba(26, 42, 74, 0.85);  /* Azul + 85% opacidade */
border: 1px solid rgba(184, 134, 11, 0.3);  /* Cobre sutilmente transparente */
```

### 3. Motion como Feedback

Toda animação deve responder a um estado, nunca ser decorativa.

**Exemplos:**
- Upgrade de categoria: sliding transition 300ms (Projeto → Bancada → Instrumentação)
- Confirmação de agendamento: pop-in do card + sucesso (Turquesa)
- Carregamento de dados: skeleton screen no formato final
- Erros: shake suave + borda Cobre piscante 1x

**Timing:**
- Rápido (micro-interações): 100–150ms
- Padrão (transições): 200–400ms
- Lento (reveals): 500–600ms

### 4. Acessibilidade & Inclusão

- Nenhum estado comunicado **apenas por cor** — adicionar ícones/padrões
- Contraste mínimo 4.5:1 para todos os textos
- Hover/focus states visíveis em **todos** os elementos interativos
- Suporte a `prefers-reduced-motion` (desabilitar animações se solicitado)
- ARIA labels para buttons, inputs e regiões dinâmicas

### 5. Componentes Reutilizáveis (shadcn/ui + Tailwind)

Implementar com alta customização via Tailwind:

| Componente | Função | Cor Principal | Exemplo |
|---|---|---|---|
| **Button** | CTA primária | Cobre | "Agendar Bancada" |
| **Button Secondary** | Ações secundárias | Turquesa | "Cancelar" |
| **Card** | Container de conteúdo | Marfim/Azul | Painel de agendamento |
| **Badge/Pill** | Status, categorias | Cobre/Turquesa | "Bancada Disponível" |
| **Input/Textarea** | Formulários | Azul border | Cadastro de projeto |
| **Sidebar** | Navegação principal | Azul Corporativo | Menu lateral |
| **Tabs** | Alternância de seção | Cobre underline | Projeto/Bancada/Instrumentação |
| **Alert/Toast** | Feedback crítico | Cobre erro, Turquesa sucesso | Confirmação de pagamento |

---

## Estrutura de Pastas (Recomendação)

```
src/
├── components/
│   ├── ui/              # shadcn/ui customizados (Button, Card, Input, etc)
│   ├── layout/          # Header, Sidebar, Footer
│   ├── features/        # Componentes específicos (AgendamentoCard, PlanSelector, etc)
├── styles/
│   ├── globals.css      # Tailwind + vars customizadas
│   ├── laplace.css      # Tokens de cor, motion, tipografia
├── lib/
│   ├── constants.ts     # Cores, timing, breakpoints
│   ├── cn.ts            # classNames utility
├── pages/               # Next.js pages (login, dashboard, admin, etc)
└── types/               # TypeScript interfaces
```

---

## Instruções para o Claude Code

### Fase 1: Setup & Design System

1. **Configurar Tailwind + shadcn/ui** com tokens da Laplace
   - Estender `tailwind.config.ts` com cores customizadas
   - Criar arquivo `laplace.css` com variáveis CSS
   - Customizar temas de componentes shadcn

2. **Criar arquivo de constantes** (`lib/constants.ts`)
   ```typescript
   export const LAPLACE_COLORS = {
     primary: '#1a2a4a',      // Azul Corporativo
     accent: '#b8860b',       // Cobre
     secondary: '#17b4a8',    // Turquesa
     neutral: '#f5f1e8',      // Marfim
     gray: '#6b7280',         // Cinza
   };
   
   export const MOTION = {
     fast: '100ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
     standard: '300ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
     slow: '500ms cubic-bezier(0.17, 0.67, 0.83, 0.67)',
   };
   ```

3. **Validar contraste WCAG** em todas as combinações (tool online: contrastchecker.com)

### Fase 2: Componentes Base

1. Implementar Button com states: default, hover, active, disabled
2. Card com glassmorphism opcional (prop `blur={true}`)
3. Badge para status (Disponível=Turquesa, Ocupado=Cobre, Manutenção=Cinza)
4. Input customizado com focus ring Cobre
5. Sidebar com navegação primária

### Fase 3: Features Específicas

1. **Seletor de Plano** (Projeto → Bancada → Instrumentação)
   - Mostrar preços com **upgrade delta**
   - Animação suave entre categorias
   - Validação de disponibilidade em tempo real

2. **Card de Agendamento**
   - Data/hora visível
   - Status com ícone + cor
   - CTA upgrade destacado (Cobre)

3. **Dashboard de Cliente**
   - Histórico de reservas (table responsiva)
   - Resumo financeiro (saldo, próximo pagamento)
   - Projetos salvos em abas

### Fase 4: Validação & Deploy

1. Testar todos os componentes em **mobile (320px), tablet (768px), desktop (1024px)**
2. Validar contraste WCAG em tools online
3. Verificar motion em `prefers-reduced-motion: reduce`
4. Documentar componentes em Storybook (opcional, primeira versão)

---

## Referências de Inspiração

Consultar os documentos anexados:
- `DESIGN_REFERENCE_LIBRARY.md` — bibliotecas UI, padrões de reels, motion design
- `DESIGN_CONCEPT_INDEX.md` — glossário de conceitos (glassmorphism, hierarquia, acessibilidade, etc)

**Pontos-chave a incorporar:**
- Glassmorphism + floating controls (reel Music Player UI @uixalamin75)
- Motion = feedback, nunca decorativo
- Lei de Fitts (alvos grandes = mais rápidos) para CTAs
- Lei de Hick (menos opções = mais rápida decisão) em seletor de plano

---

## Checklist de Qualidade

- [ ] Paleta Laplace 100% aplicada (Azul, Cobre, Marfim, Turquesa)
- [ ] Contraste WCAG 4.5:1 (texto) / 3:1 (UI) validado
- [ ] Motion suave (200–600ms) com cubic-bezier confirmado
- [ ] Responsividade testada em 320px, 768px, 1024px+
- [ ] Dark mode alinhado à paleta
- [ ] Acessibilidade: focus states, ARIA labels, sem cor-only feedback
- [ ] Componentes reutilizáveis documentados
- [ ] Git commits atômicos com mensagens claras

---

## Próximos Passos

1. Clonar/criar repositório
2. Instalar dependências (Next.js, TypeScript, Supabase, Tailwind, shadcn/ui)
3. Executar este prompt no Claude Code
4. Implementar em sprints incrementais

Sucesso! 🚀

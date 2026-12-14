# Design system

Paleta oficial da marca, sem substituições: marinho `#0A1B2C`, cobre `#D8A171`, cobre escuro `#965427`, marfim `#F6F4EF`, petróleo `#195966`, turquesa `#90DAD3`, ardósia `#4B6272`, divisória `#D4DFE1`. Tokens em `src/styles/laplace.css`; mapeamento semântico em `src/app/globals.css`; vitrine em `/design-system`.

## Proporção 60/30/10

Fundo marinho (60%), superfícies de leitura em marfim (30%), cobre como acento de ação e de destaque (10%). Nos painéis internos, o cobre fica restrito ao indicador principal.

## Contraste medido (WCAG 2.x)

| Par | Razão |
|---|---|
| Marinho sobre cobre (botão principal) | 7,67 |
| Marfim sobre petróleo (botão secundário) | 7,18 |
| Marinho sobre turquesa | 10,91 |
| Ardósia sobre marfim (texto auxiliar) | 5,81 |
| Cobre escuro sobre marfim | 5,32 |
| Ardósia clara `#A9BAC6` sobre marinho | 8,73 |
| Petróleo sobre `#DFF2EF` (selo/alerta de sucesso) | 6,79 |
| Cobre escuro sobre `#F7EADB` (aviso) | 4,94 |
| Vermelho `#8F2A22` sobre `#F6E3E0` (erro) | 6,73 |
| Ardósia sobre `#ECEEEF` (neutro) | 5,49 |

Selos e alertas usam fundos sólidos claros para manter o contraste tanto sobre o marinho quanto sobre o marfim.

## Regras aplicadas

- Situação nunca só por cor: todo selo e alerta tem ícone e rótulo.
- Movimento só como resposta (150/300/500 ms, `transform`/`opacity`), com `prefers-reduced-motion` respeitado.
- Vidro (`.glass`) apenas em elementos flutuantes (menu móvel, simulador, cartão de contas de demonstração).
- Foco visível: turquesa sobre o marinho, petróleo sobre o marfim.
- Botões de ação principal com 44 a 52 px de altura; formulários curtos, um passo por tela.
- Mensagens específicas e acionáveis; estados vazios convidam à próxima ação.

# Coletores do painel técnico

O painel técnico (`/tecnico`) mostra o que os coletores enviam para `POST /api/telemetria`. Cada equipamento tem a própria chave, gerada em **Administração → Equipamentos monitorados**. A chave aparece uma única vez; o banco guarda só o hash SHA-256. Trocar a chave invalida a anterior na hora.

Enquanto o laboratório não opera, os equipamentos de referência aparecem com **dados simulados**, identificados no painel. Ao gerar a chave de um deles ("Ligar equipamento real"), ele passa a mostrar só o que o coletor enviar.

| Equipamento | Coletor | De onde vêm os dados |
| --- | --- | --- |
| Workstations Windows | `workstation.ps1` (Agendador de Tarefas, a cada 1 min) | CIM/WMI (CPU, memória, disco, tempo ligado, data de instalação do Windows), `Get-HotFix` (última atualização), `nvidia-smi` (GPU), LibreHardwareMonitor na porta 8085 (temperatura da CPU) |
| Impressora 3D Bambu Lab | `ponte/ponte.mjs` | MQTT do modo LAN (porta 8883, usuário `bblp`, código de acesso da tela da impressora): estado, progresso, tempo restante, camadas, temperaturas, AMS (tipo, cor, % restante, umidade e temperatura do secador) |
| Nobreak | `ponte/ponte.mjs` | NUT (Network UPS Tools) na porta 3493: `ups.status`, `battery.charge`, `battery.runtime`, tensões e carga |

## Workstation

1. Copie `workstation.ps1` para `C:\Laplace\`.
2. Siga os comandos do cabeçalho do script (variáveis `LAPLACE_URL` e `LAPLACE_CHAVE` e a tarefa agendada).
3. Para a temperatura da CPU, instale o LibreHardwareMonitor e ligue **Options → Remote Web Server** (porta 8085). Sem ele, o painel mostra a temperatura como "—".

## Ponte (impressora e nobreak)

Roda num computador sempre ligado da rede do laboratório, com Node 22 ou mais novo:

```powershell
cd coletores\ponte
npm install
$env:IMPRESSORA_IP = '192.168.0.50'; $env:IMPRESSORA_SERIAL = '<serial>'; $env:IMPRESSORA_CODIGO = '<código LAN>'
$env:IMPRESSORA_CHAVE = '<chave da impressora>'; $env:NOBREAK_CHAVE = '<chave do nobreak>'
npm start
```

- A impressora precisa estar com **Modo LAN** ou **Modo desenvolvedor** ligado para aceitar MQTT local.
- O AMS só informa o restante de rolos Bambu com etiqueta. Para outros rolos, o painel mostra o rolo sem estimativa de gasto.
- O tempo restante (`mc_remaining_time`) vem em minutos nos firmwares atuais; confira no primeiro trabalho comparando com a tela da impressora.
- O nobreak precisa de um servidor NUT (`upsd`) com o driver do modelo instalado. O nome padrão do aparelho é `ups` (variável `NUT_UPS`).

## Como o painel calcula

- **Previsão de término**: hora atual + tempo restante informado pela impressora.
- **Filamento gasto**: % do rolo no início do trabalho − % atual, vezes o peso do rolo.
- **Previsto até o fim**: gasto ÷ progresso (a partir de 3%), menos o que já foi gasto. Acima de 1000 g, o valor aparece em kg.
- **Queda de energia**: o nobreak passou de `OL` (rede) para `OB` (bateria). A queda e o retorno ficam em "Eventos recentes".
- **Sem comunicação**: nenhuma leitura há mais de 3 minutos.

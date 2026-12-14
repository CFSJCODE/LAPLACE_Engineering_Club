// Configuração de referência das workstations das estações (Projeto, Bancada e Instrumentação).
// É a especificação planejada para o espaço, que ainda não está em operação: não indica estoque,
// parceria nem disponibilidade real. Programas licenciados não fazem parte do anúncio.

export const WORKSTATION_REFERENCIA = {
  modelo: 'Dell Pro Max Tower T2',
  resumo: 'Intel Core Ultra 9 285, 64 GB DDR5 ECC, NVIDIA RTX PRO 4000 Blackwell 24 GB',
  itens: [
    ['Processador', 'Intel Core Ultra 9 285 (24 núcleos, 36 MB de cache, até 5,6 GHz)'],
    ['Memória', '64 GB DDR5 ECC (2 × 32 GB, até 5.600 MT/s)'],
    ['Placa de vídeo', 'NVIDIA RTX PRO 4000 Blackwell, 24 GB GDDR7 com ECC'],
    ['Armazenamento', 'SSD M.2 de 4 TB para projetos, SSD M.2 de 256 GB de sistema e HD SATA de 2 TB'],
    ['Sistema', 'Windows 11 Pro'],
    ['Rede', 'Ethernet 2,5 Gb/s e Wi-Fi 7 com Bluetooth 5.4'],
  ] as const,
} as const

// Monitor de referência das estações. Dados conferidos na página oficial do fabricante
// (dell.com, produto 210-BTHW) em 14/12/2026.
export const MONITOR_REFERENCIA = {
  modelo: 'Dell UltraSharp 52 Thunderbolt Hub (U5226KW)',
  resumo: '51,5" curvo, 6144 × 2560 a 120 Hz, Thunderbolt 4',
  itens: [
    ['Tela', '51,5" (classe 52"), curva 4200R, formato 21:9, painel IPS Black'],
    ['Resolução', '6144 × 2560 (6K) a 120 Hz'],
    ['Imagem', '400 cd/m², contraste nativo 2.000:1, 99% DCI-P3 e 100% sRGB'],
    ['Thunderbolt', 'Thunderbolt 4 de 40 Gb/s com até 140 W de energia para notebook'],
    ['Conexões', '2 HDMI, 2 DisplayPort 1.4, hub USB-A e USB-C de 10 Gb/s, Ethernet 2,5 Gb/s e KVM'],
  ] as const,
} as const

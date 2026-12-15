<#
  Coletor das workstations do LAPLACE Engineering Club.
  Lê desempenho, temperaturas, disco e dados do Windows e envia ao painel técnico a cada execução.

  Instalação (PowerShell como administrador, uma vez):
    setx LAPLACE_CHAVE "<chave gerada em /admin/equipamentos>" /M
    setx LAPLACE_URL "https://laplaceengineeringclub.vercel.app/api/telemetria" /M
    $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -File C:\Laplace\workstation.ps1'
    $gatilho = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName 'Laplace coletor' -Action $acao -Trigger $gatilho -User 'SYSTEM' -RunLevel Highest

  Temperatura da CPU: o Windows não expõe de forma confiável. Rode o LibreHardwareMonitor com
  "Remote Web Server" ligado (porta 8085); o coletor lê http://localhost:8085/data.json.
  GPU NVIDIA: lida pelo nvidia-smi, que acompanha o driver.
#>
$ErrorActionPreference = 'Stop'
$url = $env:LAPLACE_URL
$chave = $env:LAPLACE_CHAVE
if (-not $url -or -not $chave) { throw 'Defina LAPLACE_URL e LAPLACE_CHAVE.' }

function Get-Num($v) { if ($null -eq $v -or "$v" -eq '') { return $null }; return [double]("$v" -replace ',', '.' -replace '[^0-9.\-]', '') }

$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$($env:SystemDrive)'"
$load = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average

# Temperaturas pelo LibreHardwareMonitor (opcional).
$cpuTemp = $null; $gpuTempLhm = $null
try {
  $lhm = Invoke-RestMethod -Uri 'http://localhost:8085/data.json' -TimeoutSec 3
  $sensores = @()
  function Walk($n) { $script:sensores += $n; foreach ($c in $n.Children) { Walk $c } }
  Walk $lhm
  $t = $sensores | Where-Object { $_.Type -eq 'Temperature' -or $_.SensorId -like '*temperature*' }
  $pkg = $t | Where-Object { $_.Text -match 'Package|Tctl|Tdie|Core Max' } | Select-Object -First 1
  if ($pkg) { $cpuTemp = Get-Num $pkg.Value }
  $g = $t | Where-Object { $_.Text -match 'GPU Core' } | Select-Object -First 1
  if ($g) { $gpuTempLhm = Get-Num $g.Value }
} catch { }

# GPU NVIDIA.
$gpu = $null
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) {
  $linha = & $smi.Source --query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits | Select-Object -First 1
  if ($linha) { $p = $linha -split ',\s*'; $gpu = @{ name = $p[0]; load = Get-Num $p[1]; temp = Get-Num $p[2]; used = Get-Num $p[3]; total = Get-Num $p[4] } }
}

$ultimaAtualizacao = Get-HotFix | Where-Object InstalledOn | Sort-Object InstalledOn -Descending | Select-Object -First 1
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'

$leitura = [ordered]@{
  cpuLoad      = [double]$load
  cpuTempC     = $cpuTemp
  cpuName      = $cpu.Name.Trim()
  gpuLoad      = if ($gpu) { $gpu.load } else { $null }
  gpuTempC     = if ($gpu) { $gpu.temp } else { $gpuTempLhm }
  gpuName      = if ($gpu) { $gpu.name } else { $null }
  gpuMemUsedMB = if ($gpu) { $gpu.used } else { $null }
  gpuMemTotalMB= if ($gpu) { $gpu.total } else { $null }
  ramUsedGB    = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB, 1)
  ramTotalGB   = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
  diskFreeGB   = [math]::Round($disk.FreeSpace / 1GB, 1)
  diskTotalGB  = [math]::Round($disk.Size / 1GB, 1)
  uptimeS      = [int]((Get-Date) - $os.LastBootUpTime).TotalSeconds
  osName       = $os.Caption -replace '^Microsoft ', ''
  osBuild      = "$($os.BuildNumber).$($cv.UBR)"
  osInstalledAt= $os.InstallDate.ToUniversalTime().ToString('o')
  lastUpdateAt = if ($ultimaAtualizacao) { $ultimaAtualizacao.InstalledOn.ToUniversalTime().ToString('o') } else { $null }
}
if (-not $leitura.gpuName) { $leitura.Remove('gpuName') }

$corpo = @{ reading = $leitura } | ConvertTo-Json -Depth 4 -Compress
Invoke-RestMethod -Method Post -Uri $url -Headers @{ Authorization = "Bearer $chave" } -ContentType 'application/json' -Body $corpo | Out-Null

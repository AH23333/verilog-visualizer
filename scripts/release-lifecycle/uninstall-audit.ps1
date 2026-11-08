# 真机生命周期·卸载＋残留审计（逐项列清：安装目录/注册表/快捷方式/AppData/临时目录）
# 用法：powershell -File lc-uninstall.ps1 [-TimeoutSec 180]
# ⚠ PS5.1 兼容；需 UTF-8 BOM
[CmdletBinding()] param([int]$TimeoutSec = 180)
$ErrorActionPreference = 'Stop'

$entry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Verilog' } | Select-Object -First 1
if (-not $entry) { Write-Host '（已不在卸载名册——没事可卸）'; exit 0 }

$installDir = $entry.InstallLocation
if (-not $installDir -and $entry.UninstallString -match '^"?(.+?\.exe)"?') { $installDir = Split-Path $Matches[1] -Parent }
if ($installDir) { $installDir = $installDir.Trim('"') }
Write-Host "=== 卸载 $($entry.DisplayName) $($entry.DisplayVersion)（$installDir）==="

$watch = @(
  "$env:LOCALAPPDATA\Verilog Visualizer",
  $installDir,
  "$env:APPDATA\com.verilogviz.app",
  "$env:LOCALAPPDATA\com.verilogviz.app",
  "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Verilog Visualizer.lnk",
  "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Verilog Visualizer",
  "$env:USERPROFILE\Desktop\Verilog Visualizer.lnk",
  "$env:PUBLIC\Desktop\Verilog Visualizer.lnk"
) | Select-Object -Unique
$pre = @{}
foreach ($w in $watch) { $pre[$w] = Test-Path $w }

$un = $entry.UninstallString
if ($entry.QuietUninstallString) { $un = $entry.QuietUninstallString }
$isMsi = ($entry.PSChildName -match '^\{[0-9A-Fa-f-]+\}$') -or ($un -match 'msiexec')
if ($isMsi) {
  $code = $entry.PSChildName
  Write-Host "走 msiexec /x $code /qn"
  $p = Start-Process msiexec.exe -ArgumentList '/x', $code, '/qn', '/norestart' -PassThru -Wait
} else {
  $exePath = $null
  if ($un -match '^"([^"]+)"') { $exePath = $Matches[1] }
  elseif ($un -match '^(\S+?\.exe)') { $exePath = $Matches[1] }
  $uargs = @()
  if ($un -notmatch '\s/S\b') { $uargs = @('/S') }
  Write-Host "走 $exePath $uargs"
  $p = Start-Process $exePath -ArgumentList $uargs -PassThru -Wait
}
Write-Host "卸载器退出码：$($p.ExitCode)"
Start-Sleep -Seconds 3

Write-Host "`n--- 残留审计（卸前 → 卸后）---"
foreach ($w in $watch) {
  $now = Test-Path $w
  if ($pre[$w] -and -not $now) { $mark = '✓ 已清' } elseif ($pre[$w] -and $now) { $mark = '⚠ 残留' } else { $mark = '— 本无' }
  Write-Host ("{0} {1}" -f $mark, $w)
}
$still = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Verilog' }
if ($still) { Write-Host '⚠ 卸载注册表项 残留' } else { Write-Host '✓ 卸载注册表项 已清' }

foreach ($d in @("$env:APPDATA\com.verilogviz.app", "$env:LOCALAPPDATA\com.verilogviz.app")) {
  if (Test-Path $d) {
    $items = Get-ChildItem $d -Recurse -File -ErrorAction SilentlyContinue
    $size = ($items | Measure-Object Length -Sum).Sum
    $mb = [math]::Round($size / 1MB, 2)
    Write-Host ("残留明细 {0}：{1} 颗文件 / {2} MiB" -f $d, $items.Count, $mb)
    $items | Select-Object -First 12 | ForEach-Object { Write-Host ("    " + $_.FullName.Replace($d, '.')) }
  }
}
Write-Host "`nUNINSTALL-AUDIT DONE"

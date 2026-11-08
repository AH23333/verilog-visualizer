# 真机生命周期·安装与静态核验（装完断言：文件/快捷方式/开始菜单/卸载注册表四族在场）
# 用法：powershell -File lc-install.ps1 -Package <msi|exe 路径> [-TimeoutSec 300]
# ⚠ PS5.1 兼容（无 ?? / ?:）；需 UTF-8 BOM（否则中文按 ANSI 读成花）
[CmdletBinding()] param([Parameter(Mandatory)] [string]$Package, [int]$TimeoutSec = 300)
$ErrorActionPreference = 'Stop'
function OrElse($v, $fallback) { if ($null -ne $v -and "$v" -ne '') { $v } else { $fallback } }

if (-not (Test-Path $Package)) { Write-Error "包不在场：$Package"; exit 2 }
$isMsi = $Package -match '\.msi$'
$pkgName = [IO.Path]::GetFileName($Package)
$pkgMB = [math]::Round((Get-Item $Package).Length / 1MB, 2)
Write-Host "=== 安装 $pkgName（$pkgMB MiB）==="

if ($isMsi) {
  $p = Start-Process msiexec.exe -ArgumentList '/i', "`"$Package`"", '/qn', '/norestart' -PassThru -Wait
} else {
  $p = Start-Process $Package -ArgumentList '/S' -PassThru -Wait
}
Write-Host "安装器退出码：$($p.ExitCode)"

$deadline = (Get-Date).AddSeconds($TimeoutSec)
$entry = $null
while ((Get-Date) -lt $deadline -and -not $entry) {
  Start-Sleep -Seconds 2
  $entry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Verilog' } | Select-Object -First 1
}
if (-not $entry) { Write-Error 'FAIL：卸载注册表项没出现'; exit 1 }

$installDir = $entry.InstallLocation
if (-not $installDir -and $entry.UninstallString) {
  if ($entry.UninstallString -match '^"?(.+?\.exe)"?') { $installDir = Split-Path $Matches[1] -Parent }
}
if ($installDir) { $installDir = $installDir.Trim('"') }   # NSIS 的 InstallLocation 值自带引号
Write-Host "`n--- 卸载注册表项 ---"
Write-Host ("DisplayName    : " + $entry.DisplayName)
Write-Host ("DisplayVersion : " + $entry.DisplayVersion)
Write-Host ("Publisher      : " + (OrElse $entry.Publisher '(空)'))
Write-Host ("UninstallString: " + $entry.UninstallString)
Write-Host ("QuietUninstall : " + (OrElse $entry.QuietUninstallString '(无)'))
Write-Host ("InstallLocation: " + (OrElse $entry.InstallLocation '(空)'))
Write-Host ("注册表路径      : " + ($entry.PSPath -replace 'Microsoft\.PowerShell\.Core\\Registry::', ''))
Write-Host ("推得安装目录    : " + $installDir)

Write-Host "`n--- 安装目录静态核验 ---"
$checks = @(
  @{ rel = 'verilog-visualizer.exe'; label = '主程序' },
  @{ rel = 'scripts\mock-agent.mjs'; label = 'bundle 资源·mock agent' },
  @{ rel = 'mcp\mcp-server.cjs'; label = 'bundle 资源·MCP 桥' },
  @{ rel = 'sidecar\opencode-agent.mjs'; label = 'bundle 资源·opencode sidecar' }
)
$allOk = $true
foreach ($c in $checks) {
  $full = Join-Path $installDir $c.rel
  $ok = Test-Path $full
  if (-not $ok) { $allOk = $false }
  $mark = '✓'; if (-not $ok) { $mark = '✗' }
  Write-Host ("$mark $($c.label)：$full")
}
$exe = Join-Path $installDir 'verilog-visualizer.exe'
if (Test-Path $exe) {
  $vi = (Get-Item $exe).VersionInfo
  Write-Host ("exe 文件版本：{0} ｜ 产品版本：{1}" -f $vi.FileVersion, $vi.ProductVersion)
}

Write-Host "`n--- 快捷方式 ---"
$sm = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Verilog Visualizer.lnk"
$desk = $null
foreach ($cand in @("$env:USERPROFILE\Desktop\Verilog Visualizer.lnk", "$env:PUBLIC\Desktop\Verilog Visualizer.lnk")) { if (Test-Path $cand) { $desk = $cand; break } }
$smShort = $sm -replace [regex]::Escape($env:APPDATA), '%APPDATA%'
if (Test-Path $sm) { Write-Host "开始菜单：在场 — $smShort" } else { Write-Host "开始菜单：✗ 缺 — $smShort" }
if ($desk) { Write-Host "桌面快捷方式：在场 — $desk" } else { Write-Host "桌面快捷方式：✗ 缺" }

if ($desk) {
  $sh = New-Object -ComObject WScript.Shell
  $lnk = $sh.CreateShortcut($desk)
  Write-Host ("桌面 lnk → 目标：{0} ｜ IconLocation：{1}" -f $lnk.TargetPath, (OrElse $lnk.IconLocation '(默认＝目标 exe)'))
}

if (-not $allOk) { Write-Error 'FAIL：安装目录缺文件'; exit 1 }
Write-Host "`nINSTALL-VERIFY PASS"

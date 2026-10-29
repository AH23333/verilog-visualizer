# R336／#142：真机闸的 Win32＋UIA 帮手（只做四件事：读菜单・触发・驱动原生选目录框・盯新进程/新窗）。
# Node 闸（r336-real-open-project-gate.cjs）用 execFileSync 调本档；本档只回**一行** ASCII JSON
# （非 ASCII 全部 \uXXXX 转义，避开 PS 5.1 控制台码页这颗坑）。
# ⚠ 本档须存成 UTF-8 **带 BOM**——PS 5.1 读无 BOM 的档会把中文字面量当 ANSI 读（菜单「工程」这类匹配就全断了）。
param(
  [string]$Action = 'selftest',
  [int]$AppPid = 0,
  [string]$Dir = '',
  [string]$ExpectDir = '',
  [int]$TimeoutSec = 15
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class W32 {
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr hMenu, int nPos);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetMenuString(IntPtr hMenu, uint uIDItem, StringBuilder lpString, int nMaxCount, uint uFlag);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nCount);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);
}
"@

function Esc([string]$s) {
  if ($null -eq $s) { return '' }
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $s.ToCharArray()) {
    $i = [int]$ch
    if ($i -gt 127) { [void]$sb.Append('\u{0:x4}' -f $i) } else { [void]$sb.Append($ch) }
  }
  return $sb.ToString()
}
function Out-Json($obj) {
  Write-Output (Esc (ConvertTo-Json $obj -Compress -Depth 6))
}

# ── 菜单栏现读（真 Win32 菜单，不是猜）：主窗句柄 → GetMenu → 「工程」子菜单 → 目标项＋命令 id
function Get-MenuFacts([int]$TargetPid) {
  $proc = Get-Process -Id $TargetPid
  $hwnd = $proc.MainWindowHandle
  if ($hwnd -eq [IntPtr]::Zero) { return @{ hwnd = 0; menuBar = $false } }
  $hmenu = [W32]::GetMenu($hwnd)
  if ($hmenu -eq [IntPtr]::Zero) { return @{ hwnd = [int64]$hwnd; menuBar = $false } }
  $subCount = [W32]::GetMenuItemCount($hmenu)
  $titles = New-Object System.Collections.Generic.List[string]
  $projectMenu = $false; $itemFound = $false; $itemText = ''; $itemId = 0; $accelOk = $false
  for ($i = 0; $i -lt $subCount; $i++) {
    $sb = New-Object System.Text.StringBuilder -ArgumentList 256
    [void][W32]::GetMenuString($hmenu, [uint32]$i, $sb, 256, 0x400)
    $t = $sb.ToString()
    $titles.Add($t)
    if ($t -eq [string][char]0x5de5 + [string][char]0x7a0b) {
      $projectMenu = $true
      $sub = [W32]::GetSubMenu($hmenu, $i)
      $cnt = [W32]::GetMenuItemCount($sub)
      for ($j = 0; $j -lt $cnt; $j++) {
        $sb2 = New-Object System.Text.StringBuilder -ArgumentList 512
        [void][W32]::GetMenuString($sub, [uint32]$j, $sb2, 512, 0x400)
        $it = $sb2.ToString()
        if ($it.IndexOf([string][char]0x5728 + [string][char]0x65b0 + [string][char]0x7a97 + [string][char]0x53e3 + [string][char]0x6253 + [string][char]0x5f00 + [string][char]0x5de5 + [string][char]0x7a0b) -ge 0) {
          $itemFound = $true; $itemText = $it
          $itemId = [int64][W32]::GetMenuItemID($sub, $j)
          $accelOk = ($it.IndexOf('Ctrl+Shift+O') -ge 0)
        }
      }
    }
  }
  return @{ hwnd = [int64]$hwnd; menuBar = $true; subCount = $subCount; projectMenu = $projectMenu;
    itemFound = $itemFound; itemText = $itemText; itemId = $itemId; accelOk = $accelOk; titles = $titles }
}

# ── UIA：原生选目录框（#32770，标题带「在新窗口打开工程」）
function Get-DialogElement([int]$TargetPid, [int]$WaitSec) {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $TargetPid)
  $needle = [string][char]0x5728 + [string][char]0x65b0 + [string][char]0x7a97 + [string][char]0x53e3 + [string][char]0x6253 + [string][char]0x5f00 + [string][char]0x5de5 + [string][char]0x7a0b
  $deadline = (Get-Date).AddSeconds($WaitSec)
  while ((Get-Date) -lt $deadline) {
    $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
    foreach ($w in $wins) {
      if ($w.Current.ClassName -eq '#32770' -and $w.Current.Name.IndexOf($needle) -ge 0) { return $w }
    }
    Start-Sleep -Milliseconds 400
  }
  return $null
}
function Test-DialogOpen([int]$TargetPid) {
  if ($TargetPid -le 0) { return $false }
  $el = Get-DialogElement $TargetPid 1
  return ($null -ne $el)
}

# ── 触发三梯：①真 WM_COMMAND（拿菜单命令 id 发给主窗——与真点击同一条路）
#   ② UIA 真点菜单（工程 → 在新窗口打开工程…） ③ SendKeys 加速键（Ctrl+Shift+O）
function Invoke-Trigger([int]$TargetPid, [int]$WaitSec) {
  $facts = Get-MenuFacts $TargetPid
  if (-not $facts.menuBar) { return @{ dialogFound = $false; via = 'no-menu' } }
  if ($facts.itemFound -and $facts.itemId -gt 0) {
    [void][W32]::PostMessage([IntPtr][int64]$facts.hwnd, 0x0111, [IntPtr][int64]$facts.itemId, [IntPtr]::Zero)
    if (Get-DialogElement $TargetPid 8) { return @{ dialogFound = $true; via = 'wmcommand' } }
  }
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  try {
    $hwndCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NativeWindowHandleProperty, [int]$facts.hwnd)
    $mainEl = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, $hwndCond)
    if ($mainEl) {
      $barCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuBar)
      $bar = $mainEl.FindFirst([System.Windows.Automation.TreeScope]::Children, $barCond)
      if ($bar) {
        $nameCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, ([string][char]0x5de5 + [string][char]0x7a0b))
        $proj = $bar.FindFirst([System.Windows.Automation.TreeScope]::Children, $nameCond)
        if ($proj) {
          $exp = $proj.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
          $exp.Expand()
          Start-Sleep -Milliseconds 600
          $menuCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Menu)
          $pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $TargetPid)
          $both = New-Object System.Windows.Automation.AndCondition($menuCond, $pidCond)
          $menus = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $both)
          $itemCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
          foreach ($m in $menus) {
            $items = $m.FindAll([System.Windows.Automation.TreeScope]::Descendants, $itemCond)
            foreach ($it in $items) {
              if ($it.Current.Name.IndexOf([string][char]0x6253 + [string][char]0x5f00 + [string][char]0x5de5 + [string][char]0x7a0b) -ge 0) {
                $inv = $it.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
                $inv.Invoke()
                if (Get-DialogElement $TargetPid 8) { return @{ dialogFound = $true; via = 'uia' } }
              }
            }
          }
        }
      }
    }
  } catch { }
  try {
    $wsh = New-Object -ComObject WScript.Shell
    [void]$wsh.AppActivate($TargetPid)
    Start-Sleep -Milliseconds 400
    $wsh.SendKeys('^+O')
    if (Get-DialogElement $TargetPid 8) { return @{ dialogFound = $true; via = 'sendkeys' } }
  } catch { }
  return @{ dialogFound = $false; via = 'none' }
}

# ── 真选目录：UIA 填「文件夹」编辑框 → 点「选择文件夹」→ 等框关（spawn 落在框关之后）
# 真机 dump 实读（R336）：底部编辑框 cls=Edit・name 空・ControlType 报 Pane（搜索框 cls=SearchEditBox、
# 列内编辑 cls=UIProperty 均不撞）；「选择文件夹」钮 name 恰为其名但 ControlType 也报 Pane——
# 两颗都得按 ClassName/Name 找，按 ControlType 找永远 miss。
function Invoke-Pick($dlg, [string]$PickDir) {
  $r = @{ picked = $false; editName = ''; buttonName = ''; dialogClosed = $false; err = '' }
  try {
    $clsCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'Edit')
    $edits = $dlg.FindAll([System.Windows.Automation.TreeScope]::Descendants, $clsCond)
    $chosen = $null
    if ($edits.Count -gt 0) { $chosen = $edits[0] }
    if (-not $chosen) {
      $editCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
      foreach ($e in $dlg.FindAll([System.Windows.Automation.TreeScope]::Descendants, $editCond)) {
        $n = $e.Current.Name
        if ($n.IndexOf([string][char]0x6587 + [char]0x4ef6 + [char]0x5939) -ge 0 -or $n.IndexOf('Folder') -ge 0) { $chosen = $e }
      }
    }
    if (-not $chosen) { $r.err = 'no-edit'; return $r }
    $r.editName = $chosen.Current.Name
    $ehwnd = [int64]$chosen.Current.NativeWindowHandle
    if ($ehwnd -gt 0) {
      # IFileDialog 底部这排经典控件不吃 UIA 模式（R336 真机实测 ValuePattern Unsupported）——WM_SETTEXT 直灌＋回读验真
      [void][W32]::SendMessage([IntPtr]$ehwnd, 0x000C, [IntPtr]::Zero, $PickDir)
      # 回读须走 WM_GETTEXT——GetWindowText 跨进程只读内部缓存（恒空/陈旧），这坑真机踩实过
      $sb = New-Object System.Text.StringBuilder 1024
      [void][W32]::SendMessage([IntPtr]$ehwnd, 0x000D, [IntPtr]1024, $sb)
      if ($sb.ToString() -ne $PickDir) { $r.err = 'settext-failed'; $r.editName = $sb.ToString(); return $r }
    } else {
      $vp = $chosen.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
      $vp.SetValue($PickDir)
    }
    $folderBtn = [string][char]0x9009 + [char]0x62e9 + [char]0x6587 + [char]0x4ef6 + [char]0x5939
    $target = $null
    foreach ($nm in @($folderBtn, 'Select Folder')) {
      $nameCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $nm)
      $target = $dlg.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $nameCond)
      if ($target) { break }
    }
    if (-not $target) { $r.err = 'no-button'; return $r }
    $r.buttonName = $target.Current.Name
    $bhwnd = [int64]$target.Current.NativeWindowHandle
    if ($bhwnd -gt 0) {
      # 同排经典 Button：BM_CLICK 真点
      [void][W32]::PostMessage([IntPtr]$bhwnd, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero)
    } else {
      $inv = $target.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
      $inv.Invoke()
    }
    # 关框探针必须重枚举（Test-DialogOpen）——UIA element 在窗口销毁后 .Current.Name 照样返回不抛，
    # 拿 element 存活当「框还开着」是颗死探针（真机对拍实锤：框关 0.5s、element 探针永远 true）。
    $dlgPid = [int]$dlg.Current.ProcessId
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
      if (-not (Test-DialogOpen $dlgPid)) { $r.dialogClosed = $true; $r.picked = $true; return $r }
      Start-Sleep -Milliseconds 400
    }
    $r.err = 'dialog-still-open'
  } catch { $r.err = $_.Exception.Message }
  return $r
}

# ── 盯新进程＋新窗标题（display 根＝选中的那颗：canonicalize 后带 \\?\ 前缀的照实报，比对前剥掉）
function Wait-Child([int]$ParentPid, [string]$Expect, [int]$WaitSec) {
  $deadline = (Get-Date).AddSeconds($WaitSec)
  $childPid = 0
  while ((Get-Date) -lt $deadline -and $childPid -eq 0) {
    $procs = Get-CimInstance Win32_Process -Filter "Name='verilog-visualizer.exe'"
    foreach ($p in $procs) {
      if ([int64]$p.ParentProcessId -eq [int64]$ParentPid -and [int64]$p.ProcessId -ne [int64]$ParentPid) { $childPid = [int64]$p.ProcessId }
    }
    if ($childPid -eq 0) { Start-Sleep -Milliseconds 500 }
  }
  if ($childPid -eq 0) { return @{ childPid = 0; found = $false } }
  $hwnd = [IntPtr]::Zero
  while ((Get-Date) -lt $deadline) {
    try { $cp = Get-Process -Id $childPid -ErrorAction Stop } catch { return @{ childPid = $childPid; found = $true; alive = $false } }
    if ($cp.MainWindowHandle -ne [IntPtr]::Zero) { $hwnd = $cp.MainWindowHandle; break }
    Start-Sleep -Milliseconds 400
  }
  if ($hwnd -eq [IntPtr]::Zero) { return @{ childPid = $childPid; found = $true; alive = $true; titled = $false } }
  $sb = New-Object System.Text.StringBuilder -ArgumentList 512
  [void][W32]::GetWindowText($hwnd, $sb, 512)
  $title = $sb.ToString()
  $strip = $title -replace '^\\\\\?\\', ''
  $suffix = [string][char]0x2014 + ' Verilog Visualizer'
  $isW = $false
  if ($Expect -ne '') { $isW = ($strip.StartsWith($Expect) -and $title.EndsWith($suffix)) }
  return @{ childPid = $childPid; found = $true; alive = $true; titled = $true; title = $title; titleStripped = $strip; titleIsWitness = $isW }
}

try {
switch ($Action) {
  'selftest' { Out-Json @{ ok = $true; ps = $PSVersionTable.PSVersion.ToString() } }
  'windows' {
    $list = New-Object System.Collections.Generic.List[object]
    $procs = Get-CimInstance Win32_Process -Filter "Name='verilog-visualizer.exe'"
    foreach ($p in $procs) {
      $title = ''
      try { $gp = Get-Process -Id $p.ProcessId -ErrorAction Stop; $title = $gp.MainWindowTitle } catch { }
      $list.Add(@{ pid = [int64]$p.ProcessId; ppid = [int64]$p.ParentProcessId; title = $title })
    }
    $effPid = $AppPid
    if ($effPid -le 0 -and $list.Count -eq 1) { $effPid = [int64]$list[0].pid }
    Out-Json @{ list = $list; dialogOpen = (Test-DialogOpen $effPid) }
  }
  'menu' {
    $f = Get-MenuFacts $AppPid
    Out-Json @{ hwnd = $f.hwnd; menuBar = $f.menuBar; subCount = $f.subCount; projectMenu = $f.projectMenu;
      itemFound = $f.itemFound; itemText = $f.itemText; itemId = $f.itemId; accelOk = $f.accelOk }
  }
  'trigger' { Out-Json (Invoke-Trigger $AppPid $TimeoutSec) }
  'pick' {
    $dlg = Get-DialogElement $AppPid $TimeoutSec
    if (-not $dlg) { Out-Json @{ picked = $false; dialogClosed = $false; err = 'dialog-not-found' } }
    else { Out-Json (Invoke-Pick $dlg $Dir) }
  }
  'child' { Out-Json (Wait-Child $AppPid $ExpectDir $TimeoutSec) }
  'closedialog' {
    $dlg = Get-DialogElement $AppPid 2
    if ($dlg) { [void][W32]::PostMessage([IntPtr][int64]$dlg.Current.NativeWindowHandle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero); Out-Json @{ closed = $true } }
    else { Out-Json @{ closed = $false } }
  }
  'postcmd' {
    $facts = Get-MenuFacts $AppPid
    if (-not $facts.menuBar -or $facts.itemId -le 0) { Out-Json @{ posted = $false; err = 'no-item' } }
    else {
      [void][W32]::PostMessage([IntPtr][int64]$facts.hwnd, 0x0111, [IntPtr][int64]$facts.itemId, [IntPtr]::Zero)
      Out-Json @{ posted = $true; itemId = $facts.itemId }
    }
  }
  'dumpui' {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $root = [System.Windows.Automation.AutomationElement]::RootElement
    $pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $AppPid)
    $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
    $list = New-Object System.Collections.Generic.List[object]
    foreach ($w in $wins) {
      $list.Add(@{ cls = $w.Current.ClassName; name = $w.Current.Name; type = $w.Current.ControlType.ProgrammaticName; hwnd = [int64]$w.Current.NativeWindowHandle })
    }
    Out-Json @{ list = $list }
  }
  default { Out-Json @{ ok = $false; err = "unknown-action-$Action" } }
}
} catch {
  Out-Json @{ fatal = $_.Exception.Message }
}

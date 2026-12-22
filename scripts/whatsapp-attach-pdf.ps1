param(
  [Parameter(Mandatory = $true)][string]$PdfPath,
  [string]$Phone = '',
  [string]$Message = '',
  [switch]$ClipboardOnly
)

$ErrorActionPreference = 'Stop'
$logPath = Join-Path $env:TEMP 'windal-wa-attach.log'
function Write-AttachLog([string]$text) {
  Add-Content -LiteralPath $logPath -Value ((Get-Date -Format 'HH:mm:ss') + ' ' + $text)
}
Write-AttachLog ('start pdf=' + $PdfPath + ' phone=' + $Phone)

if (-not (Test-Path -LiteralPath $PdfPath)) {
  Write-Output 'missing'
  exit 2
}

if ($ClipboardOnly -or [string]::IsNullOrWhiteSpace($Phone)) {
  Write-Output 'clipboard'
  exit 0
}

$digits = ($Phone -replace '\D', '')
if ($digits.Length -lt 10) {
  Write-Output 'clipboard'
  exit 0
}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WaAttach {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(int dwFlags, int dx, int dy, int dwData, int dwExtraInfo);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@

function Get-WhatsAppWindow {
  Get-Process | Where-Object { $_.MainWindowTitle -eq 'WhatsApp' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
}

function Get-WindowSize($hwnd) {
  $rect = New-Object WaAttach+RECT
  [WaAttach]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
  return @{ Width = ($rect.Right - $rect.Left); Height = ($rect.Bottom - $rect.Top); Rect = $rect }
}

function Force-Foreground($hwnd) {
  [WaAttach]::ShowWindow($hwnd, 9) | Out-Null
  Start-Sleep -Milliseconds 200
  $shell = New-Object -ComObject WScript.Shell
  [void]$shell.AppActivate('WhatsApp')
  $fore = [WaAttach]::GetForegroundWindow()
  $foreThread = [WaAttach]::GetWindowThreadProcessId($fore, [IntPtr]::Zero)
  $appThread = [WaAttach]::GetCurrentThreadId()
  [WaAttach]::AttachThreadInput($appThread, $foreThread, $true) | Out-Null
  [WaAttach]::SetForegroundWindow($hwnd) | Out-Null
  [WaAttach]::AttachThreadInput($appThread, $foreThread, $false) | Out-Null
  Start-Sleep -Milliseconds 250
  [void]$shell.AppActivate('WhatsApp')
}

function Click-At([int]$x, [int]$y) {
  [WaAttach]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 90
  [WaAttach]::mouse_event(0x0002, 0, 0, 0, 0)
  Start-Sleep -Milliseconds 50
  [WaAttach]::mouse_event(0x0004, 0, 0, 0, 0)
}

function Capture-Window($hwnd) {
  $rect = New-Object WaAttach+RECT
  [WaAttach]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
  $w = [Math]::Max(1, $rect.Right - $rect.Left)
  $h = [Math]::Max(1, $rect.Bottom - $rect.Top)
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bmp.Size)
  $g.Dispose()
  return @{ Bitmap = $bmp; Rect = $rect }
}

function Find-PlusButton($bmp) {
  # The attach + is the left-most icon on the compose bar. The emoji icon sits to its right and is darker.
  $y0 = [Math]::Max(0, $bmp.Height - 78)
  $y1 = $bmp.Height - 16
  $x0 = [int]($bmp.Width * 0.36)
  $x1 = [int]($bmp.Width * 0.58)
  $hits = @()
  for ($y = $y0; $y -lt $y1; $y += 2) {
    for ($x = $x0; $x -lt $x1; $x += 2) {
      $c = $bmp.GetPixel($x, $y)
      if (($c.R + $c.G + $c.B) -lt 280) { $hits += ,@($x, $y) }
    }
  }
  if ($hits.Count -lt 3) { return $null }
  $left = ($hits | ForEach-Object { $_[0] } | Measure-Object -Minimum).Minimum
  $near = $hits | Where-Object { $_[0] -le ($left + 18) }
  $cx = [int](($near | ForEach-Object { $_[0] } | Measure-Object -Average).Average)
  $cy = [int](($near | ForEach-Object { $_[1] } | Measure-Object -Average).Average)
  return @{ X = $cx; Y = $cy }
}

function Find-OpenDialog {
  $hwnd = [WaAttach]::FindWindow('#32770', 'Open')
  if ($hwnd -ne [IntPtr]::Zero -and [WaAttach]::IsWindowVisible($hwnd)) { return $hwnd }
  return [IntPtr]::Zero
}

function Set-OpenDialogFile([IntPtr]$hwnd, [string]$filePath) {
  $rename = [WaAttach]::FindWindow('#32770', 'Rename')
  if ($rename -ne [IntPtr]::Zero -and [WaAttach]::IsWindowVisible($rename)) {
    $shellRename = New-Object -ComObject WScript.Shell
    [void]$shellRename.AppActivate('Rename')
    Start-Sleep -Milliseconds 200
    $shellRename.SendKeys('{ESC}')
    Start-Sleep -Milliseconds 300
  }
  $shell = New-Object -ComObject WScript.Shell
  [void]$shell.AppActivate('Open')
  Start-Sleep -Milliseconds 300
  [System.Windows.Forms.Clipboard]::SetText($filePath)
  $shell.SendKeys('%n')
  Start-Sleep -Milliseconds 200
  $shell.SendKeys('^a')
  Start-Sleep -Milliseconds 120
  $shell.SendKeys('^v')
  Start-Sleep -Milliseconds 250
  $shell.SendKeys('{ENTER}')
}

$uri = 'whatsapp://send?phone=' + $digits
if (-not [string]::IsNullOrWhiteSpace($Message)) {
  $uri = $uri + '&text=' + [uri]::EscapeDataString($Message)
}
Start-Process $uri

$wa = $null
for ($i = 0; $i -lt 24; $i++) {
  Start-Sleep -Milliseconds 500
  $wa = Get-WhatsAppWindow
  if (-not $wa) { continue }
  Force-Foreground $wa.MainWindowHandle
  $size = Get-WindowSize $wa.MainWindowHandle
  if ($size.Width -gt 400 -and $size.Height -gt 300) { break }
}
if (-not $wa) {
  Write-Output 'no-window'
  exit 0
}
$size = Get-WindowSize $wa.MainWindowHandle
if ($size.Width -lt 400 -or $size.Height -lt 300) {
  Write-Output 'minimized'
  exit 0
}

function Wait-OpenDialog {
  for ($i = 0; $i -lt 16; $i++) {
    $found = Find-OpenDialog
    if ($found -ne [IntPtr]::Zero) { return $found }
    Start-Sleep -Milliseconds 400
  }
  return [IntPtr]::Zero
}

$attachedOk = $false
for ($attempt = 1; $attempt -le 3; $attempt++) {
  Start-Sleep -Seconds 2
  Force-Foreground $wa.MainWindowHandle
  Start-Sleep -Milliseconds 400
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
  Start-Sleep -Milliseconds 300
  Force-Foreground $wa.MainWindowHandle
  Start-Sleep -Milliseconds 300

  if ([WaAttach]::GetForegroundWindow() -ne $wa.MainWindowHandle) {
    Write-AttachLog ("attempt $attempt whatsapp not foreground")
    continue
  }

  $cap = Capture-Window $wa.MainWindowHandle
  $plus = Find-PlusButton $cap.Bitmap
  $cap.Bitmap.Dispose()
  if (-not $plus) {
    Write-AttachLog ("attempt $attempt plus not found")
    continue
  }
  Write-AttachLog ("attempt $attempt plus $($plus.X),$($plus.Y) window $($cap.Rect.Right - $cap.Rect.Left)x$($cap.Rect.Bottom - $cap.Rect.Top)")

  Click-At ($cap.Rect.Left + $plus.X) ($cap.Rect.Top + $plus.Y)
  Start-Sleep -Milliseconds 900
  # Document is the first item in the attach menu, above the plus button.
  Click-At ($cap.Rect.Left + $plus.X + 30) ($cap.Rect.Top + $plus.Y - 298)
  Start-Sleep -Seconds 1

  $dlg = Wait-OpenDialog
  if ($dlg -eq [IntPtr]::Zero) {
    Write-AttachLog ("attempt $attempt dialog not found")
    continue
  }

  Set-OpenDialogFile $dlg $PdfPath
  Start-Sleep -Seconds 2
  if ((Find-OpenDialog) -eq [IntPtr]::Zero) {
    $attachedOk = $true
    break
  }
  Write-AttachLog ("attempt $attempt dialog still open")
}

if ($attachedOk) {
  Write-AttachLog 'attached'
  Write-Output 'attached'
  exit 0
}

Write-AttachLog 'failed'
Write-Output 'failed'
exit 0

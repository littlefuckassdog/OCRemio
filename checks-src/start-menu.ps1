$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
}
'@
New-Item -ItemType Directory -Force shots | Out-Null
$n = 0
function Shot($name) {
  $script:n++
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  try { [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $bmp.Save("$PWD/shots/$('{0:d2}' -f $script:n)-$name.png") } catch { Write-Host "no screenshot: $_" }
}
function State($label) {
  Write-Host "=== $label"
  $sh = New-Object -ComObject WScript.Shell
  $dirs = "$env:APPDATA\Microsoft\Windows\Start Menu", "$env:ProgramData\Microsoft\Windows\Start Menu"
  $l = Get-ChildItem $dirs -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match 'OCRemio' }
  if (-not $l) { Write-Host 'Start menu files: none' }
  foreach ($x in $l) {
    $t = $sh.CreateShortcut($x.FullName)
    $id = (New-Object -ComObject Shell.Application).Namespace($x.DirectoryName).ParseName($x.Name).ExtendedProperty('System.AppUserModel.ID')
    Write-Host "file: $($x.FullName) -> $($t.TargetPath) exists=$(Test-Path $t.TargetPath) id=$id"
  }
  $a = Get-StartApps | Where-Object { $_.Name -match 'OCRemio' -or $_.AppID -match 'ocremio' }
  if ($a) { $a | ForEach-Object { Write-Host "Start app: $($_.Name) [$($_.AppID)]" } } else { Write-Host 'Start app: none' }
}
function SearchStart($text, $label) {
  [W]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); [W]::keybd_event(0x5B,0,2,[UIntPtr]::Zero)
  Start-Sleep 3
  [System.Windows.Forms.SendKeys]::SendWait($text)
  Start-Sleep 6
  Shot $label
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  foreach ($w in $root.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition)) {
    if ($w.Current.Name -match '^(Search|Start)$') {
      $c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)
      Write-Host "--- results for '$text' in $($w.Current.Name) ($label)"
      $w.FindAll('Descendants', $c) | ForEach-Object { Write-Host "  result: $($_.Current.Name)" }
    }
  }
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1
}
function StopApp { Get-Process OCRemio -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 3 }
function Uninstall {
  StopApp
  $u = Get-ChildItem "$env:LOCALAPPDATA\Programs", $env:ProgramFiles -Recurse -Filter 'Uninstall OCRemio.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($u) { $m = if ($u.FullName -like "$env:ProgramFiles*") { '/allusers' } else { '/currentuser' }; Start-Process $u.FullName -ArgumentList $m, '/S' -Wait; Start-Sleep 15 }
}
function Silent($exe, $extra) {
  $p = Start-Process $exe -ArgumentList (@('/S') + $extra) -PassThru
  if (-not $p.WaitForExit(420000)) { Write-Host 'installer timed out' } else { Write-Host "installer exit $($p.ExitCode)" }
}
# clicks through the wizard as a person would; $untick turns the Start menu box off
function Wizard($exe, $label, [switch]$untick) {
  $p = Start-Process $exe -PassThru
  Start-Sleep 6
  $end = (Get-Date).AddSeconds(420); $step = 0
  while (-not $p.HasExited -and (Get-Date) -lt $end) {
    $p.Refresh(); $h = $p.MainWindowHandle
    if ($h -eq 0) { Start-Sleep 1; continue }
    $b = [W]::GetDlgItem($h, 1)
    if ($b -ne 0 -and [W]::IsWindowEnabled($b)) {
      $e = [System.Windows.Automation.AutomationElement]::FromHandle($h)
      $names = $e.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)
      $bn = [System.Windows.Automation.AutomationElement]::FromHandle($b).Current.Name
      $step++; Shot "$label-step$step"; Write-Host "wizard step $step, button '$bn'"
      foreach ($x in $names) {
        if ($x.Current.Name -match 'Start menu shortcut' -and $x.Current.ControlType.ProgrammaticName -match 'CheckBox') {
          Write-Host "  box: $($x.Current.Name)"
          if ($untick) { [W]::PostMessage([IntPtr]$x.Current.NativeWindowHandle, 0xF5, 0, 0) | Out-Null; Start-Sleep 1; Shot "$label-unticked" }
        }
      }
      [W]::PostMessage($b, 0xF5, 0, 0) | Out-Null
    }
    Start-Sleep 2
  }
  Write-Host "wizard done, exited=$($p.HasExited)"
}

Write-Host (Get-CimInstance Win32_OperatingSystem).Caption (Get-CimInstance Win32_OperatingSystem).Version
Set-Service WSearch -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service WSearch -ErrorAction SilentlyContinue
Write-Host "Windows Search service: $((Get-Service WSearch -ErrorAction SilentlyContinue).Status)"
$dl = "$env:USERPROFILE\Downloads"; New-Item -ItemType Directory -Force $dl | Out-Null
foreach ($v in '1.0.5', '1.0.6') { curl.exe -sSLf -o "$dl\OCRemio-$v-win-x64-Setup.exe" "https://github.com/littlefuckassdog/OCRemio/releases/download/ocremio-$v/OCRemio-$v-win-x64-Setup.exe" }
$s5 = "$dl\OCRemio-1.0.5-win-x64-Setup.exe"; $s6 = "$dl\OCRemio-1.0.6-win-x64-Setup.exe"
Get-Item $s5, $s6 | ForEach-Object { Write-Host $_.Name $_.Length }

State 'before'
SearchStart 'ocremio' 'search-before'

Wizard $s6 'wizard'
State 'fresh 1.0.6, wizard, right after'
SearchStart 'ocremio' 'search-right-after'
Start-Sleep 30; State 'fresh 1.0.6, app has run'
StopApp
Start-Sleep 60; SearchStart 'ocremio' 'search-after-90s'
Uninstall; State 'uninstalled'

Wizard $s6 'untick' -untick
State 'fresh 1.0.6, Start menu box unticked'
StopApp; SearchStart 'ocremio' 'search-unticked'
Silent $s6; State 'same version again, silent'
Uninstall

Silent $s5; State 'fresh 1.0.5, silent'
Silent $s6; State '1.0.5 updated to 1.0.6'
Start-Sleep 20; SearchStart 'ocremio' 'search-updated'
Uninstall

Silent $s6 '/allusers'; State 'fresh 1.0.6, all users'
exit 0

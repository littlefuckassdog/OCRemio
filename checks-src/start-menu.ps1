param($scenario)
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
}
'@
New-Item -ItemType Directory -Force shots | Out-Null
$n = 0
function Shot($name) {
  $script:n++
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  try { [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); 
    $sm = New-Object System.Drawing.Bitmap $bmp, ([int]($b.Width*0.75)), ([int]($b.Height*0.75)); $ms = New-Object IO.MemoryStream; $sm.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    Write-Host "JPG $name $([Convert]::ToBase64String($ms.ToArray()))" } catch { Write-Host "no screenshot: $_" }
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
  Write-Host "windows: $(($root.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { $_.Current.Name }) -join ' | ')"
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
function Wizard($exe, [switch]$untick) {
  $p = Start-Process $exe -PassThru
  $end = (Get-Date).AddSeconds(330); $last = ''; $same = 0
  while (-not $p.HasExited -and (Get-Date) -lt $end) {
    Start-Sleep 1
    $p.Refresh(); $h = $p.MainWindowHandle
    if ($h -eq 0) { continue }
    $b = [W]::GetDlgItem($h, 1)
    if ($b -eq 0 -or -not [W]::IsWindowEnabled($b)) { continue }
    $els = @([System.Windows.Automation.AutomationElement]::FromHandle($h).FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition))
    $txt = (($els | ForEach-Object { $_.Current.Name } | Where-Object { $_ }) -join ' | ') -replace '\s+', ' '
    $txt = $txt.Substring(0, [Math]::Min(350, $txt.Length))
    if ($txt -eq $last) { $same++; if ($same -eq 4) { Shot 'stuck' }; if ($same -ge 12) { Write-Host 'STUCK'; break } } else { $same = 0; Write-Host "page: $txt" }
    $last = $txt
    foreach ($x in $els) {
      if ($x.Current.Name -match '^Create a .*Start menu shortcut' -and $x.Current.NativeWindowHandle) {
        Shot 'options'
        if ($untick -and -not $done) { [W]::PostMessage([IntPtr]$x.Current.NativeWindowHandle, 0xF5, 0, 0) | Out-Null; $done = $true; Start-Sleep 1; Shot 'unticked' }
      }
    }
    [W]::SetForegroundWindow($h) | Out-Null
    [W]::PostMessage($h, 0x111, [IntPtr]1, $b) | Out-Null
  }
  Write-Host "wizard done, exited=$($p.HasExited)"
  if (-not $p.HasExited) { $p.Kill() }
}

Write-Host (Get-CimInstance Win32_OperatingSystem).Caption (Get-CimInstance Win32_OperatingSystem).Version
Set-Service WSearch -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service WSearch -ErrorAction SilentlyContinue
Write-Host "Windows Search service: $((Get-Service WSearch -ErrorAction SilentlyContinue).Status)"
$dl = "$env:USERPROFILE\Downloads"; New-Item -ItemType Directory -Force $dl | Out-Null
foreach ($v in '1.0.5', '1.0.6') { curl.exe -sSLf -o "$dl\OCRemio-$v-win-x64-Setup.exe" "https://github.com/littlefuckassdog/OCRemio/releases/download/ocremio-$v/OCRemio-$v-win-x64-Setup.exe" }
$s5 = "$dl\OCRemio-1.0.5-win-x64-Setup.exe"; $s6 = "$dl\OCRemio-1.0.6-win-x64-Setup.exe"
Get-Item $s5, $s6 | ForEach-Object { Write-Host $_.Name $_.Length }

# how long until Start lists the app again, without anyone touching anything
function WaitListed($label) {
  $t = Get-Date
  while (((Get-Date) - $t).TotalSeconds -lt 90) {
    if (Get-StartApps | Where-Object AppID -eq 'local.ocremio') { Write-Host "listed in Start after $([int]((Get-Date) - $t).TotalSeconds)s ($label)"; return }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "still not listed after 90s ($label)"
}
switch ($scenario) {
  'fixed' {
    # the app itself is the released 1.0.6, only the installer around it is new
    Silent $s6; StopApp; Copy-Item "$env:LOCALAPPDATA\Programs\OCRemio" "$env:TEMP\app" -Recurse
    Remove-Item "$env:TEMP\app\Uninstall OCRemio.exe", "$env:TEMP\app\uninstallerIcon.ico" -ErrorAction SilentlyContinue
    npx --no-install electron-builder --win nsis --x64 --prepackaged "$env:TEMP\app" --publish never
    $new = (Get-Item release-builds/*-Setup.exe).FullName; Write-Host "built $new"
    Uninstall; State 'old one removed'
    Wizard $new; WaitListed 'new installer'; State 'new installer, defaults'; StopApp; SearchStart 'ocremio' 'a'
  }
  'untick' {
    Wizard $s6 -untick; State 'box unticked'; StopApp
    SearchStart 'ocremio' 'a'; SearchStart 'ocremio' 'b'
    Wizard $s6; WaitListed 'run again with the box ticked'; State 'run again'; StopApp; SearchStart 'ocremio' 'c'
  }
  'update' {
    Silent $s5; State '1.0.5 installed'
    Silent $s6; WaitListed 'first update'; Silent $s6; WaitListed 'second update'
    Silent $s6; SearchStart 'ocremio' 'a'
  }
  'portable' {
    $pe = "$dl\OCRemio-1.0.6-win-x64-Portable.exe"
    curl.exe -sSLf -o $pe 'https://github.com/littlefuckassdog/OCRemio/releases/download/ocremio-1.0.6/OCRemio-1.0.6-win-x64-Portable.exe'
    Start-Process $pe; Start-Sleep 40; State 'portable has run'; StopApp
    SearchStart 'ocremio' 'a'; SearchStart 'ocremio' 'b'
  }
}
exit 0

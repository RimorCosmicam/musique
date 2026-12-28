# Opens Musique the way a new listener would, with nothing set up, takes pictures of the whole screen, and closes it. For the test machine.
$ErrorActionPreference = 'Stop'; $env:MUSIQUE_DATA = "$PWD\fresh"; New-Item -ItemType Directory -Force shots, fresh | Out-Null; Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type 'using System; using System.Runtime.InteropServices; public class W { [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }'
function Shot($n) { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$PWD\shots\$n.png") }
$bad = 0; function Check($what, $ok) { if ($ok) { "ok   $what" } else { "FAIL $what"; $script:bad++ } }
$p = Start-Process out\Musique\Musique.exe -PassThru
for ($i = 0; $i -lt 60; $i++) { Start-Sleep -Milliseconds 500; $s = try { Invoke-RestMethod http://127.0.0.1:4747/api/state } catch { $null }; if ($s) { break } }; Start-Sleep 3; $p.Refresh()
Check 'a first launch opens a window and starts the engine' ($s -and $p.MainWindowHandle -ne 0 -and $p.MainWindowTitle -eq 'Musique'); Check 'it only offers a Console account' ($s.auth.plans -eq $false); Shot 'desktop-first'
$q = Start-Process out\Musique\Musique.exe -PassThru; Check 'opening it twice keeps one window' ($q.WaitForExit(8000) -and -not $p.HasExited)
[W]::ShowWindow($p.MainWindowHandle, 3) | Out-Null; Start-Sleep 2; Shot 'desktop-large'; [W]::ShowWindow($p.MainWindowHandle, 9) | Out-Null; Start-Sleep 1
$p.CloseMainWindow() | Out-Null; Check 'closing it ends the app' $p.WaitForExit(8000); Start-Sleep 1
Check 'and its engine' (-not (Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*out\Musique\node.exe' })); if (Test-Path fresh\problems.txt) { Get-Content fresh\problems.txt; $bad++ }; exit $bad

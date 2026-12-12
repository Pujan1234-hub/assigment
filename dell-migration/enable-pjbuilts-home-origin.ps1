$ErrorActionPreference='Stop'
$d=Join-Path $env:USERPROFILE 'PJBUILTS-Hosting'
$node='C:\Program Files\nodejs\node.exe'
$task='PJBUILTS-Website'
$home=Join-Path $d 'public\index.html'
$server=Join-Path $d 'server.mjs'
if(!(Test-Path $home) -or !(Test-Path $server)){throw 'Existing PJBUILTS hosting folder missing'}
& $node --check $server
if($LASTEXITCODE -ne 0){throw 'Website code syntax failed'}
function Test-Home {try{$h=Invoke-RestMethod 'http://127.0.0.1:8792/health' -TimeoutSec 3;return ($h.ok -eq $true -and $h.service -eq 'PJBUILTS Dell website preview')}catch{return $false}}
if(!(Test-Home)){throw 'Existing local website not responding; no changes'}
$html=[IO.File]::ReadAllText($home)
if(!$html.Contains('https://tass.pjbuilts.com/')){
 $link='<div id="pj-tass-link" style="text-align:center;padding:18px"><a href="https://tass.pjbuilts.com/" style="display:inline-block;padding:12px 22px;border:1px solid #c8a76a;border-radius:12px;color:inherit;text-decoration:none;font-weight:700">Tass House &mdash; Play online</a></div>'
 $m=[regex]::Match($html,'(?i)</footer>')
 if(!$m.Success){$m=[regex]::Match($html,'(?i)</body>')}
 if(!$m.Success){throw 'Homepage link anchor missing'}
 Copy-Item $home (Join-Path $d "index.before-tass-$(Get-Date -Format yyyyMMddHHmmss).bak")
 [IO.File]::WriteAllText($home,$html.Insert($m.Index,$link),[Text.UTF8Encoding]::new($false))
}
$existing=Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
if(!$existing){
 $a=New-ScheduledTaskAction -Execute $node -Argument 'server.mjs' -WorkingDirectory $d
 $t=New-ScheduledTaskTrigger -AtStartup
 $p=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U -RunLevel Limited
 $s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
 Register-ScheduledTask -TaskName $task -Action $a -Trigger $t -Principal $p -Settings $s | Out-Null
 try{
  $listen=Get-NetTCPConnection -LocalPort 8792 -State Listen | Select-Object -First 1
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($listen.OwningProcess)"
  if(!$proc -or $proc.ExecutablePath -ne $node -or $proc.CommandLine -notmatch 'server\.mjs'){throw 'Unrecognized website process; not stopped'}
  Stop-Process -Id $listen.OwningProcess
  Start-ScheduledTask -TaskName $task
  $ok=$false
  for($i=0;$i -lt 15;$i++){if((Test-Home) -and (Get-ScheduledTask -TaskName $task).State -eq 'Running'){$ok=$true;break};Start-Sleep -Seconds 1}
  if(!$ok){throw 'Startup task did not respond'}
 }catch{
  Stop-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $task -Confirm:$false
  if(!(Test-Home)){Start-Process -FilePath $node -ArgumentList 'server.mjs' -WorkingDirectory $d -WindowStyle Minimized}
  throw
 }
}else{
 if($existing.Actions[0].WorkingDirectory -ne $d -or $existing.Actions[0].Execute -ne $node -or $existing.State -ne 'Running'){throw 'Existing website task differs; not overwritten'}
}
$c="$env:USERPROFILE\.cloudflared\pjbuilts-test.yml"
$x='C:\Program Files (x86)\cloudflared\cloudflared.exe'
$yaml=[IO.File]::ReadAllText($c)
if(!$yaml.Contains('home-origin.pjbuilts.com')){
 $m=[regex]::Match($yaml,'(?m)^([ \t]*)-\s*service:\s*http_status:404[ \t]*\r?$')
 if(!$m.Success){throw 'Tunnel catchall missing; no tunnel changes'}
 $i=$m.Groups[1].Value
 $nl=[Environment]::NewLine
 $tmp="$c.home.tmp.yml"
 [IO.File]::WriteAllText($tmp,$yaml.Insert($m.Index,($i+'- hostname: home-origin.pjbuilts.com'+$nl+$i+'  service: http://127.0.0.1:8792'+$nl)),[Text.UTF8Encoding]::new($false))
 & $x tunnel --config $tmp ingress validate
 if($LASTEXITCODE -ne 0){throw 'Invalid tunnel config; unchanged'}
 Copy-Item $c "$c.home-$(Get-Date -Format yyyyMMddHHmmss).bak"
 Copy-Item $tmp $c -Force
 Stop-ScheduledTask -TaskName 'PJBUILTS-Secure-Tunnel'
 Start-Sleep -Seconds 3
 Start-ScheduledTask -TaskName 'PJBUILTS-Secure-Tunnel'
}
Write-Host 'PJBUILTS HOME ORIGIN READY - live domain not switched' -ForegroundColor Green
Start-Process 'https://home-origin.pjbuilts.com/'

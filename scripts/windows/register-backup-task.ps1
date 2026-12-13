<#
.SYNOPSIS
Registers a Windows Task Scheduler job to run daily encrypted ERP backups at 00:00 IST
and process due durable background jobs in Mode B (Zero-Subscription Local Server).
#>
param(
  [string]$ProjectRoot = "D:\multi-store-retail-erp-vercel",
  [string]$TaskName = "RetailERP-Free-DailyBackup"
)

$ErrorActionPreference = "Stop"
$workerEntry = Join-Path $ProjectRoot "apps\jobs\dist\worker.js"
$nodeExe = (Get-Command node).Source

$action = New-ScheduledTaskAction -Execute $nodeExe -Argument "--env-file=.env `"$workerEntry`" --once" -WorkingDirectory $ProjectRoot
$triggerDaily = New-ScheduledTaskTrigger -Daily -At "00:00"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggerDaily -Settings $settings -Description "Daily 00:00 IST encrypted Retail ERP backup & durable job catch-up" -Force
Write-Host "Registered Windows Scheduled Task '$TaskName' -> $nodeExe $workerEntry --once"

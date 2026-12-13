<#
.SYNOPSIS
Registers Mode B Local Server startup tasks on Windows Boot (NestJS API + Durable Jobs Worker)
with automatic restart on failure. Does not expose PostgreSQL directly to the public internet.
#>
param(
  [string]$ProjectRoot = "D:\multi-store-retail-erp-vercel"
)

$ErrorActionPreference = "Stop"
$nodeExe = (Get-Command node).Source
$apiEntry = Join-Path $ProjectRoot "apps\api\dist\main.js"
$workerEntry = Join-Path $ProjectRoot "apps\jobs\dist\worker.js"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Days 365) -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1)

$apiAction = New-ScheduledTaskAction -Execute $nodeExe -Argument "--env-file=.env `"$apiEntry`"" -WorkingDirectory (Join-Path $ProjectRoot "apps\api")
$workerAction = New-ScheduledTaskAction -Execute $nodeExe -Argument "--env-file=.env `"$workerEntry`"" -WorkingDirectory (Join-Path $ProjectRoot "apps\jobs")
$bootTrigger = New-ScheduledTaskTrigger -AtStartup

Register-ScheduledTask -TaskName "RetailERP-LocalAPI" -Action $apiAction -Trigger $bootTrigger -Settings $settings -Description "Retail ERP Central NestJS API (Mode B Local Server)" -Force
Register-ScheduledTask -TaskName "RetailERP-LocalJobsWorker" -Action $workerAction -Trigger $bootTrigger -Settings $settings -Description "Retail ERP Durable Jobs & Backup Worker (Mode B Local Server)" -Force

Write-Host "Registered Mode B startup tasks: RetailERP-LocalAPI and RetailERP-LocalJobsWorker"

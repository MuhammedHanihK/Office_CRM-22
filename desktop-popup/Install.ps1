$script = Join-Path $PSScriptRoot 'QuickEntry.ps1'
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'Startup', 'Desktop') {
  $link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($folder)) 'Office CRM Quick Entry.lnk'))
  $link.TargetPath = 'powershell.exe'
  $link.Arguments = "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
  $link.WorkingDirectory = $PSScriptRoot
  $link.WindowStyle = 7
  $link.Save()
}
Start-Process (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Office CRM Quick Entry.lnk')
Write-Host 'Installed. The popup now starts with Windows.'

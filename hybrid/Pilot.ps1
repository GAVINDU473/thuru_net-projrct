param([switch]$Reset,[switch]$Upload,[string]$LocalDb,[string]$Owner,[int]$Gid)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$dir=Join-Path $env:LOCALAPPDATA 'ThuruNetPilot'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file=Join-Path $dir 'pool.xml'
if ($Reset -or !(Test-Path $file)) {
    $user=Read-Host 'Session pooler user (postgres.projectref)'
    if ($user -notmatch '^postgres\.[a-z0-9]{20}$') { throw 'Copy User from Session pooler' }
    $pw=Read-Host 'Original database password' -AsSecureString
    [pscredential]::new($user,$pw) | Export-Clixml -Path $file
}
$credential=Import-Clixml $file
$env:TN_POOL_HOST='aws-1-ap-southeast-1.pooler.supabase.com'
$env:TN_POOL_USER=$credential.UserName
$options=@()
if ($Upload) {
    if (!$LocalDb -or !$Owner -or $Gid -lt 1) { throw 'Supply LocalDb, Owner and Gid' }
    $options=@('--upload','--path',$LocalDb,'--owner',$Owner,'--gid',"$Gid")
}
try {
    $env:TN_PILOT_PASSWORD=$credential.GetNetworkCredential().Password
    & .\.venv\Scripts\python.exe -m hybrid.pilot @options
} finally {
    Remove-Item Env:TN_PILOT_PASSWORD,Env:TN_POOL_USER,Env:TN_POOL_HOST -ErrorAction SilentlyContinue
}

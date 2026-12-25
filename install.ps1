# Installs the Atlas terminal agent for the current user, from https://github.com/lenzebest-max/atlas/releases/latest/download/Atlas-Terminal.zip
# It goes to %LOCALAPPDATA%\AtlasTerminal and is added to your own PATH. No administrator rights are needed. -Remove takes it away again.
param([switch]$Remove)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'AtlasTerminal'; $bin = Join-Path $dir 'bin'
function Set-AtlasPath([bool]$add) {
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $old = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  $parts = @($old -split ';' | Where-Object { $_ -and $_ -ne $bin }); if ($add) { $parts += $bin }; $new = $parts -join ';'
  # The second call tells Windows that the environment changed, so that new terminals see it.
  if ($new -ne $old) { $key.SetValue('Path', $new, 'ExpandString'); [Environment]::SetEnvironmentVariable('ATLAS_PATH_SET', $null, 'User') }
  $key.Close()
}
function Stop-Atlas { if (Test-Path "$bin\atlas.cmd") { try { & "$bin\atlas.cmd" serve --stop 2>$null | Out-Null } catch { } } }
if ($Remove) {
  Stop-Atlas; Set-AtlasPath $false
  if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
  Write-Host 'Atlas was removed. Your chats were not deleted.'; return
}
if (-not [Environment]::Is64BitOperatingSystem) { throw 'Atlas needs 64-bit Windows.' }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$work = Join-Path ([IO.Path]::GetTempPath()) ('atlas-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory $work | Out-Null
try {
  Write-Host 'Downloading Atlas...'
  $zip = Join-Path $work 'atlas.zip'; Invoke-WebRequest -UseBasicParsing 'https://github.com/lenzebest-max/atlas/releases/latest/download/Atlas-Terminal.zip' -OutFile $zip
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne 'b74301534183bd016bd690356daec322dacc8c583576730896bf8bd857045555') { throw 'The download does not match this script. Run the command again in a few minutes.' }
  $new = Join-Path $work 'new'; Expand-Archive -LiteralPath $zip -DestinationPath $new
  if (-not (Test-Path "$new\bin\atlas.cmd")) { throw 'The download is not complete.' }
  Stop-Atlas; if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
  Move-Item -LiteralPath $new $dir; Set-AtlasPath $true; $env:Path = "$env:Path;$bin"
  Write-Host ''; Write-Host 'Atlas is installed. Next:'; Write-Host '  atlas online signin'; Write-Host '  atlas'
} finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }

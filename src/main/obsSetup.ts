/**
 * The streaming computer's setup tool.
 *
 * OBS can be driven over the network once its WebSocket server is on, but
 * turning it on, installing the multi-stream plugin and giving that plugin the
 * Facebook key can only be done on the computer OBS runs on. So Vea writes a
 * small folder (to a USB stick or a shared folder) with a PowerShell script and
 * what it needs to know. Run once on the streaming computer, it:
 *
 *  - checks whether obs-multi-rtmp is installed, and installs it only if not;
 *  - turns on OBS's WebSocket server with the password Vea already has;
 *  - lets that port through the Windows firewall on private networks;
 *  - writes the YouTube key as OBS's main stream and Facebook as a second
 *    output that starts and stops with it;
 *  - can make OBS open when Windows starts.
 *
 * Every file it changes is copied to `<file>.vea-respaldo` first. OBS rewrites
 * its settings when it closes, so the script waits for OBS to be closed.
 */

import { app, BrowserWindow, dialog, shell } from 'electron';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { ObsLocalInfo, ObsSetupOptions } from '../shared/ipc';
import { appendErrorLog } from './store';
import { getControlWindow } from './windows';

const FOLDER = 'Preparar OBS (Vea)';

function clean(value: unknown): ObsSetupOptions | null {
  const v = (value ?? {}) as Record<string, unknown>;
  const port = typeof v.port === 'number' && Number.isInteger(v.port) && v.port > 0 && v.port < 65536 ? v.port : 4455;
  const password = typeof v.password === 'string' ? v.password.slice(0, 256) : '';
  const key = (k: unknown) => (typeof k === 'string' && /^[A-Za-z0-9_-]{0,120}$/.test(k.trim()) ? k.trim() : '');
  if (password.length < 6) return null;
  return { port, password, youtubeKey: key(v.youtubeKey), facebookKey: key(v.facebookKey), local: v.local === true };
}

function writeTool(dir: string, options: ObsSetupOptions): void {
  fs.mkdirSync(dir, { recursive: true });
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  // Windows PowerShell 5.1 reads a script without a BOM as ANSI, which breaks the accents.
  fs.writeFileSync(path.join(dir, 'preparar-obs.ps1'), Buffer.concat([bom, Buffer.from(SCRIPT.replace(/\r?\n/g, '\r\n'))]));
  fs.writeFileSync(path.join(dir, 'Preparar OBS.cmd'), LAUNCHER.replace(/\r?\n/g, '\r\n'));
  fs.writeFileSync(path.join(dir, 'vea-obs.json'), JSON.stringify(options, null, 2));
}

export async function saveObsSetupTool(value: unknown): Promise<string | null> {
  const options = clean(value);
  if (!options) return null;
  const parent = getControlWindow() ?? BrowserWindow.getFocusedWindow();
  const pick = {
    title: 'Dónde guardar la herramienta para la computadora de transmisión',
    buttonLabel: 'Guardar aquí',
    properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>,
  };
  const result = parent ? await dialog.showOpenDialog(parent, pick) : await dialog.showOpenDialog(pick);
  if (result.canceled || !result.filePaths[0]) return null;
  const dir = path.join(result.filePaths[0], FOLDER);
  try {
    writeTool(dir, { ...options, local: false });
    fs.writeFileSync(path.join(dir, 'LEAME.txt'), README.replace(/\r?\n/g, '\r\n'));
    shell.showItemInFolder(path.join(dir, 'Preparar OBS.cmd'));
    return dir;
  } catch (err) {
    appendErrorLog('obs setup tool save failed', String(err));
    return null;
  }
}

/**
 * OBS on this computer: the same tool, run straight away. It is written to
 * Vea's own data folder and deletes its copy of the keys once it has read them.
 */
export async function runObsSetupHere(value: unknown): Promise<'started' | 'unsupported' | 'failed'> {
  const options = clean(value);
  if (!options) return 'failed';
  if (process.platform !== 'win32') return 'unsupported';
  const dir = path.join(app.getPath('userData'), 'obs-setup');
  try {
    writeTool(dir, { ...options, local: true });
    const error = await shell.openPath(path.join(dir, 'Preparar OBS.cmd'));
    if (error) throw new Error(error);
    return 'started';
  } catch (err) {
    appendErrorLog('obs setup here failed', String(err));
    return 'failed';
  }
}

// ── OBS on this computer ─────────────────────────────────────────────────────

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 5000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
  });
}

/** Where OBS's program is, or null when it is not installed. */
async function findObs(): Promise<string | null> {
  if (process.platform === 'win32') {
    for (const key of ['HKLM\\SOFTWARE\\OBS Studio', 'HKLM\\SOFTWARE\\WOW6432Node\\OBS Studio']) {
      const out = await run('reg', ['query', key, '/ve']);
      const dir = /REG_SZ\s+(.+)/.exec(out)?.[1]?.trim();
      const exe = dir ? path.join(dir, 'bin', '64bit', 'obs64.exe') : null;
      if (exe && fs.existsSync(exe)) return exe;
    }
    const guess = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'obs-studio', 'bin', '64bit', 'obs64.exe');
    return fs.existsSync(guess) ? guess : null;
  }
  if (process.platform === 'darwin') {
    return fs.existsSync('/Applications/OBS.app') ? '/Applications/OBS.app' : null;
  }
  const out = (await run('which', ['obs'])).trim();
  return out || null;
}

async function obsRunning(): Promise<boolean> {
  if (process.platform === 'win32') {
    return /obs64\.exe/i.test(await run('tasklist', ['/FI', 'IMAGENAME eq obs64.exe', '/NH']));
  }
  return (await run('pgrep', ['-ix', 'obs'])).trim().length > 0;
}

export async function obsLocal(): Promise<ObsLocalInfo> {
  const [exe, running] = await Promise.all([findObs(), obsRunning()]);
  return { installed: exe !== null || running, running };
}

export async function obsLaunch(): Promise<'opened' | 'running' | 'missing' | 'failed'> {
  if (await obsRunning()) return 'running';
  const exe = await findObs();
  if (!exe) return 'missing';
  try {
    const child =
      process.platform === 'darwin'
        ? spawn('open', ['-a', exe], { detached: true, stdio: 'ignore' })
        : // OBS looks for its files next to where it starts, so it starts in its own folder.
          // After a power cut it would ask about safe mode; a volunteer should not have to answer that.
          spawn(exe, ['--disable-shutdown-check'], { cwd: path.dirname(exe), detached: true, stdio: 'ignore' });
    child.on('error', (err) => appendErrorLog('obs launch failed', String(err)));
    child.unref();
    return 'opened';
  } catch (err) {
    appendErrorLog('obs launch failed', String(err));
    return 'failed';
  }
}

const README = `Preparar OBS para Vea
=====================

1. Copie esta carpeta a la computadora de transmisión (la que tiene OBS).
2. Cierre OBS si está abierto.
3. Haga doble clic en «Preparar OBS.cmd». Windows pedirá permiso de administrador.
4. Cuando termine, abra OBS. En Vea, vaya a Configuración › Transmisión y pulse «Buscar OBS en la red».

Solo hace falta una vez. Para cambiar una clave más adelante, guarde la herramienta
de nuevo desde Vea y vuelva a ejecutarla.

vea-obs.json lleva las claves de transmisión y la contraseña de OBS: borre esta
carpeta del USB cuando termine.
`;

const LAUNCHER = `@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0preparar-obs.ps1"
`;

// PowerShell, kept free of backticks and dollar-brace so it can live in a template string.
const SCRIPT = String.raw`
# Preparar OBS para Vea. Generado por Vea; se puede volver a ejecutar sin peligro.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

function Say($text) { Write-Host $text }
function Ok($text) { Write-Host ('  [OK] ' + $text) -ForegroundColor Green }
function Warn($text) { Write-Host ('  [!]  ' + $text) -ForegroundColor Yellow }
function Done($code) {
  Write-Host ''
  Read-Host 'Pulsa Enter para cerrar' | Out-Null
  exit $code
}

# Administrador: instalar el complemento y abrir el firewall lo necesitan.
$me = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  $self = $MyInvocation.MyCommand.Path
  Start-Process powershell.exe -Verb RunAs -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "' + $self + '"')
  exit 0
}

Say ''
Say 'Preparar OBS para Vea'
Say '====================='
Say ''

$cfgFile = Join-Path $here 'vea-obs.json'
if (-not (Test-Path $cfgFile)) { Warn 'Falta vea-obs.json junto a este archivo. Guarde la herramienta otra vez desde Vea.'; Done 1 }
$cfg = Get-Content -Raw -Encoding UTF8 $cfgFile | ConvertFrom-Json
$port = [int]$cfg.port
if ($port -le 0) { $port = 4455 }
# Vea en esta misma computadora: no hace falta abrir nada a la red.
$local = ($cfg.local -eq $true)
# La copia que Vea dejó en su propia carpeta lleva las claves: ya no hace falta.
if ($local) { Remove-Item -Force $cfgFile -ErrorAction SilentlyContinue }

$utf8 = New-Object System.Text.UTF8Encoding($false)
function Backup($file) {
  if (Test-Path $file) { Copy-Item -Force $file ($file + '.vea-respaldo') }
}
function WriteJson($file, $object) {
  $dir = Split-Path -Parent $file
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  Backup $file
  [System.IO.File]::WriteAllText($file, (ConvertTo-Json -InputObject $object -Depth 30), $utf8)
}
function ReadJson($file) {
  if (-not (Test-Path $file)) { return $null }
  try { return (Get-Content -Raw -Encoding UTF8 $file | ConvertFrom-Json) } catch { return $null }
}
function SetProp($object, $name, $value) {
  if ($object.PSObject.Properties[$name]) { $object.$name = $value }
  else { $object | Add-Member -NotePropertyName $name -NotePropertyValue $value }
}

# 1. OBS
$obsDir = $null
foreach ($key in @('HKLM:\SOFTWARE\OBS Studio', 'HKLM:\SOFTWARE\WOW6432Node\OBS Studio')) {
  try {
    $value = (Get-ItemProperty -Path $key -ErrorAction Stop).'(default)'
    if ($value -and (Test-Path $value)) { $obsDir = $value; break }
  } catch {}
}
if (-not $obsDir) {
  $guess = Join-Path $env:ProgramFiles 'obs-studio'
  if (Test-Path $guess) { $obsDir = $guess }
}
if (-not $obsDir) {
  Warn 'No se encontró OBS en esta computadora. Instálelo desde https://obsproject.com y ejecute esto de nuevo.'
  Done 1
}
$obsExe = Join-Path $obsDir 'bin\64bit\obs64.exe'
Ok ('OBS está en ' + $obsDir)

# OBS guarda sus ajustes al cerrarse y borraría los cambios de abajo.
while (Get-Process -Name obs64 -ErrorAction SilentlyContinue) {
  Warn 'OBS está abierto. Ciérrelo y pulse Enter.'
  Read-Host | Out-Null
}

$appData = Join-Path $env:APPDATA 'obs-studio'

# 2. Complemento obs-multi-rtmp (YouTube y Facebook a la vez)
$pluginNew = Join-Path $env:ProgramData 'obs-studio\plugins\obs-multi-rtmp'
$pluginOld = Join-Path $obsDir 'obs-plugins\64bit\obs-multi-rtmp.dll'
if ((Test-Path $pluginNew) -or (Test-Path $pluginOld)) {
  Ok 'El complemento obs-multi-rtmp ya está instalado. No se reinstala.'
} else {
  Say '  Instalando el complemento obs-multi-rtmp...'
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $release = Invoke-RestMethod -UseBasicParsing -Headers @{ 'User-Agent' = 'Vea' } -Uri 'https://api.github.com/repos/sorayuki/obs-multi-rtmp/releases/latest'
    $asset = $release.assets | Where-Object { $_.name -match 'windows-x64-Installer\.exe$' } | Select-Object -First 1
    if (-not $asset) { throw 'no hay instalador para Windows en la última versión' }
    $installer = Join-Path $env:TEMP $asset.name
    Invoke-WebRequest -UseBasicParsing -Uri $asset.browser_download_url -OutFile $installer
    Start-Process -FilePath $installer -ArgumentList '/S' -Wait
    if (Test-Path $pluginNew) { Ok ('Complemento instalado (' + $release.tag_name + ').') }
    else { throw 'el instalador terminó pero no se ve el complemento' }
  } catch {
    Warn ('No se pudo instalar el complemento: ' + $_.Exception.Message)
    Warn 'Instálelo a mano desde https://github.com/sorayuki/obs-multi-rtmp/releases y ejecute esto de nuevo.'
  }
}

# 3. Servidor WebSocket, para que Vea controle OBS
$wsFile = Join-Path $appData 'plugin_config\obs-websocket\config.json'
$ws = ReadJson $wsFile
if (-not $ws) { $ws = New-Object PSObject }
SetProp $ws 'first_load' $false
SetProp $ws 'server_enabled' $true
SetProp $ws 'server_port' $port
SetProp $ws 'auth_required' $true
SetProp $ws 'server_password' ([string]$cfg.password)
if (-not $ws.PSObject.Properties['alerts_enabled']) { SetProp $ws 'alerts_enabled' $false }
WriteJson $wsFile $ws
Ok ('Servidor WebSocket activado en el puerto ' + $port + ', con la contraseña de Vea.')

if ($local) {
  # Una regla que dejó una preparación anterior para otra computadora ya no hace falta.
  Get-NetFirewallRule -DisplayName 'OBS WebSocket (Vea)' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  Ok 'Firewall de Windows: cerrado. Vea está en esta misma computadora.'
} else {
  try {
    $rule = 'OBS WebSocket (Vea)'
    Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Private,Domain | Out-Null
    Ok 'Firewall de Windows: permitido en redes privadas.'
  } catch {
    Warn 'No se pudo abrir el firewall. Si Windows pregunta al abrir OBS, permita Redes privadas.'
  }
}

# 4. Claves de transmisión, en el perfil que OBS usa
$profileName = $null
foreach ($ini in @((Join-Path $appData 'user.ini'), (Join-Path $appData 'global.ini'))) {
  if (Test-Path $ini) {
    $line = Select-String -Path $ini -Pattern '^ProfileDir=(.+)$' | Select-Object -First 1
    if ($line) { $profileName = $line.Matches[0].Groups[1].Value.Trim(); break }
  }
}
$profiles = Join-Path $appData 'basic\profiles'
$profileDir = $null
if ($profileName -and (Test-Path (Join-Path $profiles $profileName))) { $profileDir = Join-Path $profiles $profileName }
elseif (Test-Path $profiles) {
  $first = Get-ChildItem -Directory $profiles | Select-Object -First 1
  if ($first) { $profileDir = $first.FullName }
}

$youtube = [string]$cfg.youtubeKey
$facebook = [string]$cfg.facebookKey
if (($youtube -or $facebook) -and -not $profileDir) {
  Warn 'OBS todavía no tiene un perfil. Abre OBS una vez, ciérralo y ejecuta esto de nuevo para guardar las claves.'
}
$current = $null
if ($profileDir) { $current = ReadJson (Join-Path $profileDir 'service.json') }
if ($profileDir -and $youtube -and $current -and $current.settings -and ([string]$current.settings.key -eq $youtube)) {
  Ok 'OBS ya transmite a YouTube con esta clave.'
} elseif ($profileDir -and $youtube) {
  $service = New-Object PSObject
  SetProp $service 'type' 'rtmp_custom'
  $settings = New-Object PSObject
  SetProp $settings 'server' 'rtmp://a.rtmp.youtube.com/live2'
  SetProp $settings 'key' $youtube
  SetProp $settings 'use_auth' $false
  SetProp $service 'settings' $settings
  WriteJson (Join-Path $profileDir 'service.json') $service
  Ok 'YouTube es la transmisión principal de OBS.'
}
if ($profileDir -and $facebook) {
  $mrFile = Join-Path $profileDir 'obs-multi-rtmp.json'
  $mr = ReadJson $mrFile
  if (-not $mr) { $mr = New-Object PSObject }
  $targets = New-Object System.Collections.ArrayList
  if ($mr.PSObject.Properties['targets'] -and $mr.targets) { foreach ($t in @($mr.targets)) { [void]$targets.Add($t) } }
  $fb = $null
  foreach ($t in $targets) {
    $server = ''
    if ($t.PSObject.Properties['service-param'] -and $t.'service-param' -and $t.'service-param'.PSObject.Properties['server']) { $server = [string]$t.'service-param'.server }
    if ($t.name -match 'facebook' -or $server -match 'facebook') { $fb = $t; break }
  }
  $param = New-Object PSObject
  SetProp $param 'server' 'rtmps://live-api-s.facebook.com:443/rtmp/'
  SetProp $param 'key' $facebook
  if ($fb) {
    SetProp $fb 'service-param' $param
    SetProp $fb 'sync-start' $true
    SetProp $fb 'sync-stop' $true
    SetProp $fb 'enabled' $true
  } else {
    $fb = New-Object PSObject
    SetProp $fb 'id' ('vea' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
    SetProp $fb 'name' 'Facebook'
    SetProp $fb 'protocol' 'RTMP'
    SetProp $fb 'service-param' $param
    SetProp $fb 'output-param' (New-Object PSObject)
    SetProp $fb 'sync-start' $true
    SetProp $fb 'sync-stop' $true
    SetProp $fb 'enabled' $true
    [void]$targets.Add($fb)
  }
  SetProp $mr 'targets' ([object[]]$targets.ToArray())
  if (-not $mr.PSObject.Properties['video_configs']) { SetProp $mr 'video_configs' @() }
  if (-not $mr.PSObject.Properties['audio_configs']) { SetProp $mr 'audio_configs' @() }
  WriteJson $mrFile $mr
  Ok 'Facebook se transmite junto con la transmisión principal (obs-multi-rtmp).'
}

# 5. Abrir OBS al encender (con OBS aquí, Vea lo abre: Configuración > Transmisión)
$answer = 'N'
if (-not $local) {
Say ''
$answer = Read-Host '¿Abrir OBS automáticamente al encender esta computadora? (S/N)'
}
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'OBS Studio (Vea).lnk'
if ($local) {
  # Vea abre OBS si se le pide; no hace falta el acceso directo.
} elseif ($answer -match '^[sSyY]') {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($link)
  $shortcut.TargetPath = $obsExe
  $shortcut.WorkingDirectory = Split-Path -Parent $obsExe
  $shortcut.Arguments = '--disable-shutdown-check'
  $shortcut.Save()
  Ok 'OBS se abrirá al iniciar Windows.'
} elseif (Test-Path $link) {
  Remove-Item -Force $link
  Ok 'OBS ya no se abre solo al iniciar Windows.'
}

# 6. Listo
if ($local) {
  Say ''
  Say 'Listo. Vea se conecta solo cuando OBS está abierto.'
  Say ''
  $open = Read-Host '¿Abrir OBS ahora? (S/N)'
  if ($open -match '^[sSyY]') {
    Start-Process -FilePath $obsExe -WorkingDirectory (Split-Path -Parent $obsExe)
  }
  Done 0
}
$ips = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^(127|169\.254)\.' } | ForEach-Object { $_.IPAddress })
Say ''
Say 'Listo.'
Say ('  Dirección de esta computadora: ' + ($ips -join ', '))
Say ('  Puerto: ' + $port)
Say '  En Vea: Configuración > Transmisión > Buscar OBS en la red.'
Say ''
$open = Read-Host '¿Abrir OBS ahora? (S/N)'
if ($open -match '^[sSyY]') {
  Start-Process -FilePath $obsExe -WorkingDirectory (Split-Path -Parent $obsExe)
}
Done 0
`;

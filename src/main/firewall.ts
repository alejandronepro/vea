/**
 * Letting other computers on the church network reach Vea.
 *
 * When Vea first serves to the network (lower thirds for OBS on another
 * computer, the phone remote), Windows asks once whether to allow it. Closing
 * that window or pressing Cancel leaves Block rules for Vea.exe behind, and a
 * Block rule wins over any Allow rule, so OBS on the other computer just shows
 * nothing. The Mac's application firewall does the same with its own prompt.
 *
 * `repairFirewall` puts it right: on Windows it removes Vea's inbound Block
 * rules and adds one Allow rule for Vea.exe, limited to the local network,
 * through the UAC prompt. On a Mac it adds Vea to the application firewall and
 * unblocks it, through the administrator password prompt.
 *
 * No Electron imports, so .devtools/firewall.mjs can run it on a CI runner.
 */

import { execFile } from 'child_process';
import type { FirewallInfo, FirewallRepair } from '../shared/ipc';

/** The rule Vea owns on Windows. Re-running replaces it. */
export const WINDOWS_RULE = 'Vea (red local)';
const SOCKETFILTERFW = '/usr/libexec/ApplicationFirewall/socketfilterfw';
/** The UAC or password prompt waits for a person. */
const PROMPT_TIMEOUT = 180_000;

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

function run(file: string, args: string[], timeout = 30_000): Promise<Run> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 1 << 20 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : -1) : 0;
      resolve({ code, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });
}

/** A PowerShell single-quoted string. */
function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function powershell(script: string, timeout?: number): Promise<Run> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], timeout);
}

/** Inbound rules whose program is this exe, however Windows spelled the path. */
function windowsRulesFor(exe: string): string {
  return `$exe = ${psQuote(exe)}
$mine = @(Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
  Where-Object { $_.Program -and [Environment]::ExpandEnvironmentVariables($_.Program) -ieq $exe } |
  Get-NetFirewallRule -ErrorAction SilentlyContinue |
  Where-Object { $_.Direction -eq 'Inbound' })`;
}

export function windowsStatusScript(exe: string): string {
  return `${windowsRulesFor(exe)}
$on = @(Get-NetFirewallProfile -ErrorAction SilentlyContinue | Where-Object { $_.Enabled -eq 'True' }).Count
$active = @($mine | Where-Object { $_.Enabled -eq 'True' })
@{
  on = $on
  block = @($active | Where-Object { $_.Action -eq 'Block' }).Count
  allow = @($active | Where-Object { $_.Action -eq 'Allow' }).Count
} | ConvertTo-Json -Compress`;
}

export function windowsRepairScript(exe: string): string {
  return `$ErrorActionPreference = 'Stop'
try {
${windowsRulesFor(exe)}
  $mine | Where-Object { $_.Action -eq 'Block' } | Remove-NetFirewallRule
  Get-NetFirewallRule -DisplayName ${psQuote(WINDOWS_RULE)} -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName ${psQuote(WINDOWS_RULE)} \`
    -Description 'Rótulos para OBS y control remoto desde el teléfono, solo en la red local.' \`
    -Direction Inbound -Program $exe -Action Allow -Profile Any -RemoteAddress LocalSubnet | Out-Null
  exit 0
} catch {
  exit 2
}`;
}

/** Starts the repair script elevated; 1223 is Windows' "cancelled by the user". */
function windowsElevate(script: string): string {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return `try {
  $p = Start-Process -FilePath powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden \`
    -ArgumentList @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', '${encoded}')
  exit $p.ExitCode
} catch {
  exit 1223
}`;
}

async function windowsStatus(exe: string): Promise<FirewallInfo> {
  const out = await powershell(windowsStatusScript(exe));
  try {
    const v = JSON.parse(out.stdout.trim()) as { on: number; block: number; allow: number };
    if (v.on === 0) return { platform: 'win', state: 'off' };
    if (v.block > 0) return { platform: 'win', state: 'blocked' };
    return { platform: 'win', state: v.allow > 0 ? 'open' : 'missing' };
  } catch {
    return { platform: 'win', state: 'unknown' };
  }
}

/** /Applications/Vea.app from /Applications/Vea.app/Contents/MacOS/Vea. */
export function macBundle(exe: string): string {
  const at = exe.indexOf('.app/');
  return at >= 0 ? exe.slice(0, at + 4) : exe;
}

/** Wording changed across macOS versions, so each reading is loose. */
export function readMacStatus(global: string, blockAll: string, app: string): FirewallInfo {
  const enabled = /enabled|state = [12]/i.test(global) && !/disabled|state = 0/i.test(global);
  if (!enabled) return { platform: 'mac', state: 'off' };
  // "…block all state set to enabled." on older macOS, "Firewall is blocking all
  // non-essential incoming connections." on newer ones.
  const all =
    !/(disabled|\boff\b|not blocking)/i.test(blockAll) && /(enabled|\bon\b|is blocking all)/i.test(blockAll);
  if (all) return { platform: 'mac', state: 'blocked', blockAll: true };
  if (/not part of|not in the|does not exist|no such/i.test(app)) return { platform: 'mac', state: 'missing' };
  if (/permit|allow/i.test(app)) return { platform: 'mac', state: 'open' };
  if (/block/i.test(app)) return { platform: 'mac', state: 'blocked' };
  return { platform: 'mac', state: 'unknown' };
}

async function macStatus(bundle: string): Promise<FirewallInfo> {
  const [global, blockAll, app] = await Promise.all([
    run(SOCKETFILTERFW, ['--getglobalstate']),
    run(SOCKETFILTERFW, ['--getblockall']),
    run(SOCKETFILTERFW, ['--getappblocked', bundle]),
  ]);
  if (global.code !== 0 && !global.stdout) return { platform: 'mac', state: 'unknown' };
  return readMacStatus(global.stdout, blockAll.stdout, app.stdout + app.stderr);
}

/** An AppleScript string literal. */
function asQuote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** The shell commands the repair runs as administrator. */
export function macRepairCommand(bundle: string, blockAll: boolean): string {
  const q = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;
  return [
    ...(blockAll ? [`${q(SOCKETFILTERFW)} --setblockall off`] : []),
    `${q(SOCKETFILTERFW)} --add ${q(bundle)}`,
    `${q(SOCKETFILTERFW)} --unblockapp ${q(bundle)}`,
  ].join(' ; ');
}

export function macRepairScript(bundle: string, blockAll: boolean): string {
  return `do shell script ${asQuote(macRepairCommand(bundle, blockAll))} with prompt "Vea quiere permitir conexiones desde la red local (rótulos para OBS y control remoto)." with administrator privileges`;
}

/** Where the firewall stands for this app. `exe` is process.execPath. */
export function firewallStatus(exe: string, platform: NodeJS.Platform = process.platform): Promise<FirewallInfo> {
  if (platform === 'win32') return windowsStatus(exe);
  if (platform === 'darwin') return macStatus(macBundle(exe));
  return Promise.resolve({ platform: 'other', state: 'unknown' });
}

/** Let the local network reach this app, asking the person for permission. */
export async function repairFirewall(exe: string, platform: NodeJS.Platform = process.platform): Promise<FirewallRepair> {
  if (platform === 'win32') {
    const out = await powershell(windowsElevate(windowsRepairScript(exe)), PROMPT_TIMEOUT);
    const info = await windowsStatus(exe);
    if (out.code === 1223) return { result: 'cancelled', info };
    return { result: out.code === 0 && info.state !== 'blocked' ? 'done' : 'failed', info };
  }
  if (platform === 'darwin') {
    const bundle = macBundle(exe);
    const before = await macStatus(bundle);
    const out = await run('osascript', ['-e', macRepairScript(bundle, !!before.blockAll)], PROMPT_TIMEOUT);
    const info = await macStatus(bundle);
    if (out.code !== 0 && /-128|cancel/i.test(out.stderr)) return { result: 'cancelled', info };
    return { result: out.code === 0 ? 'done' : 'failed', info };
  }
  return { result: 'unsupported', info: { platform: 'other', state: 'unknown' } };
}

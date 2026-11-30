// "Configurar firewall de nuevo" on a real Windows or Mac machine.
//
//   node .devtools/firewall.mjs <path to Vea.exe or .../Vea.app/Contents/MacOS/Vea>
//
// Windows (run as an administrator, as on the Actions runner): turns the
// firewall on, adds the Block rules Windows leaves when someone cancels its
// prompt, then runs the same repair the button runs, through Start-Process
// -Verb RunAs, and checks the Block rules are gone and one Allow rule is left.
//
// Mac: checks the status reading, compiles the AppleScript the button runs,
// and with passwordless sudo (the Actions runner) blocks Vea in the application
// firewall and runs the repair's commands to unblock it. Without sudo it only
// reports the status. Pass --prompt to run the real repair, password prompt
// and all, on a Mac with someone at it.
//
// Exits non-zero on any failure. Uses dist/main/firewall.js, so build first.

import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);
const fw = require(path.resolve('dist/main/firewall.js'));
const exe = path.resolve(process.argv[2] ?? process.execPath);
const prompt = process.argv.includes('--prompt');
let failed = 0;

function check(ok, what, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
}

function ps(script) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim();
}

async function windows() {
  const q = `'${exe.replace(/'/g, "''")}'`;
  ps('Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled True');
  // What Windows leaves behind when its prompt is cancelled: Block, TCP and UDP.
  ps(`Get-NetFirewallRule -DisplayName 'Vea' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
      New-NetFirewallRule -DisplayName 'Vea' -Direction Inbound -Program ${q} -Action Block -Protocol TCP -Profile Private,Public | Out-Null
      New-NetFirewallRule -DisplayName 'Vea' -Direction Inbound -Program ${q} -Action Block -Protocol UDP -Profile Private,Public | Out-Null`);
  const before = await fw.firewallStatus(exe, 'win32');
  check(before.state === 'blocked', 'status reads blocked after a cancelled prompt', before.state);

  const first = await fw.repairFirewall(exe, 'win32');
  check(first.result === 'done', 'repair through UAC finishes', first.result);
  check(first.info.state === 'open', 'status reads open after repair', first.info.state);

  const rules = JSON.parse(
    ps(`ConvertTo-Json -Compress -InputObject @(Get-NetFirewallApplicationFilter | Where-Object { $_.Program -ieq ${q} } | Get-NetFirewallRule |
        Where-Object Direction -eq 'Inbound' | ForEach-Object {
          @{ name = $_.DisplayName; action = "$($_.Action)"; profile = "$($_.Profile)";
             remote = (@($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ',') } })`) || '[]',
  );
  console.log('     rules:', JSON.stringify(rules));
  check(!rules.some((r) => r.action === 'Block'), 'no Block rule is left for Vea');
  const mine = rules.filter((r) => r.name === fw.WINDOWS_RULE);
  check(mine.length === 1 && mine[0].action === 'Allow', 'one Allow rule named ' + fw.WINDOWS_RULE);
  check(mine[0]?.remote === 'LocalSubnet', 'the Allow rule is limited to the local network', mine[0]?.remote);

  const again = await fw.repairFirewall(exe, 'win32');
  const count = Number(ps(`@(Get-NetFirewallRule -DisplayName '${fw.WINDOWS_RULE}' -ErrorAction SilentlyContinue).Count`));
  check(again.result === 'done' && count === 1, 'running it again keeps one rule', `${again.result}, ${count}`);
}

function sh(file, args) {
  try {
    return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    return String(err.stdout ?? '') + String(err.stderr ?? '');
  }
}

async function mac() {
  const bundle = fw.macBundle(exe);
  check(bundle.endsWith('.app'), 'finds the .app bundle', bundle);

  // The wording of socketfilterfw across macOS versions.
  const R = fw.readMacStatus;
  check(R('Firewall is disabled. (State = 0)', '', '').state === 'off', 'reads firewall off');
  check(R('Firewall is enabled. (State = 1)', 'Firewall has block all state set to disabled.', `The application ${bundle} is not part of the firewall`).state === 'missing', 'reads not listed');
  check(R('Firewall is enabled. (State = 1)', 'Firewall has block all state set to disabled.', `${bundle} is permitted to accept incoming connections`).state === 'open', 'reads permitted');
  check(R('Firewall is enabled. (State = 1)', 'Firewall has block all state set to disabled.', `${bundle} is blocked from accepting incoming connections`).state === 'blocked', 'reads blocked');
  check(R('Firewall is enabled. (State = 1)', 'Firewall has block all state set to enabled.', '').blockAll === true, 'reads block all');
  check(R('Firewall is enabled. (State = 1)', 'Firewall is blocking all non-essential incoming connections.', '').blockAll === true, 'reads block all (newer wording)');

  // The AppleScript the button runs must compile (osacompile does not run it).
  for (const all of [false, true]) {
    const out = path.join(process.env.TMPDIR ?? '/tmp', `vea-fw-${all}.scpt`);
    const res = sh('osacompile', ['-o', out, '-e', fw.macRepairScript(bundle, all)]);
    check(!/error/i.test(res), `repair AppleScript compiles (block all ${all})`, res);
  }

  const now = await fw.firewallStatus(exe, 'darwin');
  console.log('     status on this Mac:', JSON.stringify(now));
  check(now.state !== 'unknown', 'status can be read on this Mac', now.state);

  if (prompt) {
    console.log('     running the real repair: answer the password prompt on this Mac');
    const out = await fw.repairFirewall(exe, 'darwin');
    console.log('     repair:', JSON.stringify(out));
    check(out.result === 'done' && (out.info.state === 'open' || out.info.state === 'off'), 'repair with the password prompt', out.result);
    return;
  }

  const sudo = sh('sudo', ['-n', 'true']) === '';
  if (!sudo) {
    console.log('     no passwordless sudo: skipping block-and-repair');
    return;
  }
  const sfw = '/usr/libexec/ApplicationFirewall/socketfilterfw';
  sh('sudo', [sfw, '--setglobalstate', 'on']);
  sh('sudo', [sfw, '--add', bundle]);
  sh('sudo', [sfw, '--blockapp', bundle]);
  const blocked = await fw.firewallStatus(exe, 'darwin');
  check(blocked.state === 'blocked', 'status reads blocked after Deny', blocked.state);
  sh('sudo', ['sh', '-c', fw.macRepairCommand(bundle, !!blocked.blockAll)]);
  const after = await fw.firewallStatus(exe, 'darwin');
  check(after.state === 'open', 'repair commands unblock Vea', after.state);
  const set = sh('sudo', [sfw, '--setblockall', 'on']);
  const raw = sh(sfw, ['--getblockall']);
  console.log(`     --setblockall on: ${set.replace(/\s+/g, ' ')}`);
  console.log(`     --getblockall: ${raw.replace(/\s+/g, ' ')}`);
  const all = await fw.firewallStatus(exe, 'darwin');
  if (/disabled|\boff\b/i.test(raw)) {
    // Newer macOS ignores --setblockall from the command line; nothing to read.
    console.log('     Block all did not turn on here: skipping its check');
  } else {
    check(all.state === 'blocked' && all.blockAll === true, 'status reads Block all incoming', JSON.stringify(all));
  }
  sh('sudo', ['sh', '-c', fw.macRepairCommand(bundle, true)]);
  const fixed = await fw.firewallStatus(exe, 'darwin');
  check(fixed.state === 'open', 'repair turns Block all off and allows Vea', fixed.state);
}

if (process.platform === 'win32') await windows();
else if (process.platform === 'darwin') await mac();
else console.log('Windows or Mac only; nothing to do here.');

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

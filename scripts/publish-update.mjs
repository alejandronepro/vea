#!/usr/bin/env node
/**
 * publish-update.mjs — sign the installer build and put it where the installed
 * copies of Vea look for updates (src/main/updater.ts).
 *
 *   npm run dist:win:installer          # bump "version" in package.json first
 *   npm run dist:mac:download           # optional: the Mac download
 *   npm run publish:update              # → the Raspberry Pi over scp
 *   npm run publish:update -- --out DIR # → a folder, to upload online yourself
 *
 * What it uploads: Vea-Setup-<v>.exe and, when built, Vea-<v>-mac.dmg; then
 * latest.yml with a `signature:` line added, and mac.yml, signed the same way
 * over "mac\n<version>\n<sha512>", which installed Mac copies (0.1.39 and
 * later) update from and the website's download button reads. The .yml
 * files go last, so nothing checking mid-upload sees a version whose file is
 * not there yet.
 *
 * Signing key: ~/.config/vea/update-signing-key.pem (or VEA_UPDATE_KEY). It
 * lives on the Pi; scripts/publish-from-ci.sh signs CI builds there. Its
 * public half is RELEASE_PUBLIC_KEY in src/main/updater.ts. Lose the private
 * key and installed copies can no longer be updated; they need a manual install
 * of a build carrying the new public key.
 *
 * Pi address: VEA_PI (default avaldez@192.168.0.2:apps/church/vea-web/releases/),
 * plus VEA_SSH_OPTS for scp/ssh when away from its network, e.g.
 *   VEA_PI=avaldez@73.106.126.246:apps/church/vea-web/releases/ \
 *   VEA_SSH_OPTS='-o HostKeyAlias=192.168.0.2' npm run publish:update
 * the folder deploy/web serves at https://vea.valdezapps.com/updates/.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const release = path.join(root, 'release');
const keyFile = process.env.VEA_UPDATE_KEY ?? path.join(os.homedir(), '.config', 'vea', 'update-signing-key.pem');
const target = process.env.VEA_PI ?? 'avaldez@192.168.0.2:apps/church/vea-web/releases/';
const sshOpts = (process.env.VEA_SSH_OPTS ?? '').split(/\s+/).filter(Boolean);
const outIdx = process.argv.indexOf('--out');
const outDir = outIdx > 0 ? process.argv[outIdx + 1] : null;

function fail(message) {
  console.error(`publish-update: ${message}`);
  process.exit(1);
}

const manifestPath = path.join(release, 'latest.yml');
if (!fs.existsSync(manifestPath)) fail('release/latest.yml not found. Run npm run dist:win:installer first.');
const manifest = fs.readFileSync(manifestPath, 'utf8');
const field = (key) => manifest.match(new RegExp(`^${key}:[ \\t]*(.+)$`, 'm'))?.[1].trim().replace(/^['"]|['"]$/g, '');
const version = field('version');
const file = field('path');
const sha512 = field('sha512');
if (!version || !file || !sha512) fail('release/latest.yml is missing version, path or sha512.');

const pkgVersion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
if (pkgVersion !== version) fail(`latest.yml is ${version} but package.json is ${pkgVersion}. Rebuild the installer.`);

const installer = path.join(release, file);
if (!fs.existsSync(installer)) fail(`${file} not found in release/.`);
const actual = crypto.createHash('sha512').update(fs.readFileSync(installer)).digest('base64');
if (actual !== sha512) fail(`${file} does not match latest.yml (rebuilt since?).`);

if (!fs.existsSync(keyFile)) fail(`signing key not found at ${keyFile}.`);
const signature = crypto
  .sign(null, Buffer.from(`${version}\n${sha512}`), fs.readFileSync(keyFile, 'utf8'))
  .toString('base64');
const signed = `${manifest.trimEnd()}\nsignature: ${signature}\n`;

const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'vea-publish-'));
fs.writeFileSync(path.join(staging, 'latest.yml'), signed);
const binaries = [installer];
const manifests = ['latest.yml'];

const dmgName = `Vea-${version}-mac.dmg`;
const dmg = path.join(release, dmgName);
if (fs.existsSync(dmg)) {
  const bytes = fs.readFileSync(dmg);
  const dmgSha = crypto.createHash('sha512').update(bytes).digest('base64');
  // "mac\n" first, so this signature can never pass for a Windows one.
  const macSignature = crypto
    .sign(null, Buffer.from(`mac\n${version}\n${dmgSha}`), fs.readFileSync(keyFile, 'utf8'))
    .toString('base64');
  fs.writeFileSync(
    path.join(staging, 'mac.yml'),
    `version: ${version}\npath: ${dmgName}\nsha512: ${dmgSha}\nsize: ${bytes.length}\nsignature: ${macSignature}\n`,
  );
  binaries.push(dmg);
  manifests.push('mac.yml');
} else {
  console.log(`(no ${dmgName} in release/; publishing Windows only)`);
}

if (outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of binaries) fs.copyFileSync(f, path.join(outDir, path.basename(f)));
  for (const m of manifests) fs.copyFileSync(path.join(staging, m), path.join(outDir, m));
  console.log(`Vea ${version} written to ${outDir}. Upload the installers first, then ${manifests.join(' and ')}.`);
} else {
  const [host, dir] = target.split(':');
  const remoteDir = dir.endsWith('/') ? dir : `${dir}/`;
  console.log(`Uploading Vea ${version} to ${target} …`);
  execFileSync('scp', [...sshOpts, ...binaries, `${host}:${remoteDir}`], { stdio: 'inherit' });
  for (const m of manifests) {
    execFileSync('scp', [...sshOpts, path.join(staging, m), `${host}:${remoteDir}${m}.new`], { stdio: 'inherit' });
  }
  // Swap the manifests in whole, then drop files older than this release.
  const keep = binaries.map((f) => `! -name '${path.basename(f)}'`).join(' ');
  execFileSync(
    'ssh',
    [
      ...sshOpts,
      host,
      `cd '${remoteDir}' && ${manifests.map((m) => `mv ${m}.new ${m}`).join(' && ')}` +
        ` && find . -maxdepth 1 \\( -name 'Vea-Setup-*.exe' -o -name 'Vea-*-mac.dmg' \\) ${keep} -delete`,
    ],
    { stdio: 'inherit' },
  );
  console.log(`Done. Installed copies of Vea will pick up ${version} within a few hours, or from Settings → Actualizaciones → Buscar ahora.`);
}
fs.rmSync(staging, { recursive: true, force: true });

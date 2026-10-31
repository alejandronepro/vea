// The installer build: same app, without the recordings (they are copied in
// from beside the installer — see build/installer.nsh).
const yaml = require('fs').readFileSync(__dirname + '/electron-builder.yml', 'utf8');
const base = require('js-yaml').load(yaml);
module.exports = {
  ...base,
  extraResources: [],
  compression: 'normal',
  // NSIS 3.12 instead of electron-builder's default 3.0.4.1, whose System.dll
  // plugin crashed (0xC0000005, System.dll+0x1581) on about half of the
  // silent installs on Windows Server 2025.
  toolsets: { ...(base.toolsets || {}), nsis: '1.2.1' },
  win: { ...base.win, target: [{ target: 'nsis', arch: ['x64'] }] },
  // Only so electron-builder writes latest.yml beside the installer; Vea's own
  // updater reads it (src/main/updater.ts) and scripts/publish-update.mjs
  // signs and uploads it. electron-builder itself never publishes.
  publish: [{ provider: 'generic', url: 'https://vea.valdezapps.com/updates/' }],
};

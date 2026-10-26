// The installer build: same app, without the recordings (they are copied in
// from beside the installer — see build/installer.nsh).
const yaml = require('fs').readFileSync(__dirname + '/electron-builder.yml', 'utf8');
const base = require('js-yaml').load(yaml);
module.exports = {
  ...base,
  extraResources: [],
  compression: 'normal',
  win: { ...base.win, target: [{ target: 'nsis', arch: ['x64'] }] },
  // Only so electron-builder writes latest.yml beside the installer; Vea's own
  // updater reads it (src/main/updater.ts) and scripts/publish-update.mjs
  // signs and uploads it. electron-builder itself never publishes.
  publish: [{ provider: 'generic', url: 'https://vea.valdezapps.com/updates/' }],
};

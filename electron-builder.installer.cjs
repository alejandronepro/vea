// The installer build: same app, without the recordings (they are copied in
// from beside the installer — see build/installer.nsh).
const yaml = require('fs').readFileSync(__dirname + '/electron-builder.yml', 'utf8');
const base = require('js-yaml').load(yaml);
module.exports = {
  ...base,
  extraResources: [],
  compression: 'normal',
  win: { ...base.win, target: [{ target: 'nsis', arch: ['x64'] }] },
};

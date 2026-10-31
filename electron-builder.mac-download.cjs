// The Mac build offered on the website: the full app without the recordings,
// which stay off the public site. They go in
// ~/Library/Application Support/Vea/hymnal-audio (see installedAudioRoot in
// src/main/paths.ts). The full dmg, recordings included, is `npm run dist:mac`.
const yaml = require('fs').readFileSync(__dirname + '/electron-builder.yml', 'utf8');
const base = require('js-yaml').load(yaml);
module.exports = {
  ...base,
  extraResources: [],
  compression: 'normal',
  mac: { ...base.mac, artifactName: 'Vea-${version}-mac.${ext}' },
};

#!/usr/bin/env node
const { execSync } = require('child_process');
const hymn = process.argv[2] || '050';
const slide = process.argv[3] || '02';
const tsv = execSync(`tesseract Letra/${hymn}/${slide}.jpg stdout -l spa --psm 6 tsv 2>/dev/null`, {encoding:'utf8'});
const rows = tsv.split('\n');
const lines = {};
for (let i = 1; i < rows.length; i++) {
  const cols = rows[i].split('\t');
  if (cols.length < 12 || parseInt(cols[0]) !== 5) continue;
  const top = parseInt(cols[7]);
  const left = parseInt(cols[6]);
  const text = (cols[11] || '').trim();
  if (!text || top > 600) continue;
  const key = Math.round(top / 60) * 60;
  if (!lines[key]) lines[key] = {minLeft: 9999, avgTop: top, words: []};
  if (left < lines[key].minLeft) lines[key].minLeft = left;
  lines[key].words.push(text);
}
const sorted = Object.keys(lines).sort((a,b)=>parseInt(a)-parseInt(b));
sorted.forEach(k => {
  const indent = lines[k].minLeft > 230 ? '   ' : '';
  console.log(`y=${k.padStart(3)} L=${String(lines[k].minLeft).padStart(3)}: ${indent}${lines[k].words.join(' ')}`);
});

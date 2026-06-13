const {execSync} = require('child_process');
const hymn = 120;

// Expected: Slide 02 has S1 (words 0-26 = 27 words)
// Slide 03 has C (words 27-38 = 12 words?, need to count)

for (const slide of ['02', '03']) {
  const tsv = execSync(`tesseract Letra/${String(hymn).padStart(3,'0')}/${slide}.jpg stdout -l spa --psm 6 tsv 2>/dev/null`, {encoding:'utf8'});
  const words = [];
  tsv.split('\n').forEach(r => {
    const c = r.split('\t');
    if (c[0] === '5' && c.length >= 12) {
      const l = parseInt(c[6]), t = parseInt(c[7]);
      const txt = (c[11] || '').trim();
      if (!isNaN(l) && !isNaN(t) && t < 600 && txt) words.push({l, t, w: txt});
    }
  });
  console.log(`Slide ${slide}: ${words.length} words OCR'd`);
  // Show first few words
  console.log('  First 5:', words.slice(0, 5).map(w => w.w).join(' '));
  console.log('  Last 5:', words.slice(-5).map(w => w.w).join(' '));
}

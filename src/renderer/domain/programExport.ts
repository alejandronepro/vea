/**
 * A program as something to hand out: plain text for WhatsApp, and a page for
 * the printed bulletin. Headers stay (they are how a bulletin reads), notes and
 * skipped items do not (they are for the operator).
 */
import type { Cue, Service } from '../../shared/types';
import { cueTitle } from './deck';

export interface ProgramLine {
  kind: 'section' | 'item';
  text: string;
}

export function programLines(service: Service, services: Service[]): ProgramLine[] {
  const out: ProgramLine[] = [];
  const walk = (cues: Cue[], seen: Set<string>) => {
    for (const cue of cues) {
      if (cue.skipped || cue.kind === 'note' || cue.kind === 'screen') continue;
      if (cue.kind === 'section') {
        out.push({ kind: 'section', text: cue.title || cue.label });
        continue;
      }
      if (cue.kind === 'service') {
        const nested = services.find((s) => s.id === cue.ref);
        if (nested && !seen.has(nested.id)) walk(nested.cues, new Set([...seen, nested.id]));
        continue;
      }
      out.push({ kind: 'item', text: cueTitle(cue) });
    }
  };
  walk(service.cues, new Set([service.id]));
  return out;
}

export function programWhen(service: Service, language: 'es' | 'en'): string {
  if (!service.date) return service.time ?? '';
  const day = new Date(`${service.date}T12:00:00`);
  if (Number.isNaN(day.getTime())) return service.time ?? '';
  // "Culto del sábado 5 de diciembre" already says the day; saying it again
  // (or a different one, the day the program was made) only confuses.
  if (/\b\d{1,2}\b/.test(service.name)) return service.time ?? '';
  const text = day.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' });
  return service.time ? `${text}, ${service.time}` : text;
}

/** WhatsApp's own markup: *bold* for the name and the headers. */
export function programText(service: Service, services: Service[], language: 'es' | 'en'): string {
  const when = programWhen(service, language);
  const lines = [`*${service.name}*`];
  if (when) lines.push(when);
  lines.push('');
  let n = 0;
  for (const line of programLines(service, services)) {
    if (line.kind === 'section') {
      if (lines[lines.length - 1] !== '') lines.push('');
      lines.push(`*${line.text}*`);
    } else {
      n += 1;
      lines.push(`${n}. ${line.text}`);
    }
  }
  return lines.join('\n').trim();
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** A one-page bulletin, printed to PDF by main. */
export function programHtml(service: Service, services: Service[], language: 'es' | 'en'): string {
  const when = programWhen(service, language);
  let n = 0;
  const rows = programLines(service, services)
    .map((line) => {
      if (line.kind === 'section') return `<h2>${escape(line.text)}</h2>`;
      n += 1;
      return `<p class="item"><span class="n">${n}</span>${escape(line.text)}</p>`;
    })
    .join('\n');
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>${escape(service.name)}</title>
<style>
@page { margin: 18mm 20mm; }
body { font: 13pt/1.45 'Segoe UI', system-ui, -apple-system, sans-serif; color: #1d1916; margin: 0; }
h1 { font-size: 24pt; line-height: 1.1; margin: 0 0 4pt; letter-spacing: -0.01em; }
.when { color: #57504a; margin: 0 0 18pt; text-transform: capitalize; }
h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: 0.06em; color: #0e7f7a; margin: 16pt 0 4pt; border-bottom: 1px solid #e4ddd3; padding-bottom: 3pt; }
.item { margin: 0; padding: 4pt 0; display: flex; gap: 10pt; break-inside: avoid; }
.n { color: #8a8179; min-width: 18pt; text-align: right; font-variant-numeric: tabular-nums; }
</style></head><body>
<h1>${escape(service.name)}</h1>
${when ? `<p class="when">${escape(when)}</p>` : ''}
${rows}
</body></html>`;
}

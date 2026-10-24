// Port of build-from-alignment.mjs show-time model (lead 5000, overlap 1650, maxLines 1).
export function showTimes(starts, ends, targetLeadMs = 5000, overlapMs = 1650) {
  const SHORT_LINE_MS = 3000, minLeadMs = 1500, MAX_DEAD_MS = 0, MAX_LEAD_MS = 9000, MAX_SUNG_LINE_MS = 13000;
  const timing = new Array(starts.length).fill(null);
  if (starts[0] != null) timing[0] = Math.max(0, starts[0] - targetLeadMs);
  for (let i = 1; i < timing.length; i++) {
    const start = starts[i]; if (start == null) continue;
    const prevLineStart = starts[i - 1];
    let prevEnd = ends[i - 1];
    if (prevEnd != null && prevLineStart != null) prevEnd = Math.min(prevEnd, prevLineStart + MAX_SUNG_LINE_MS);
    let show = start - targetLeadMs;
    if (prevEnd != null) {
      const prevLineDur = prevLineStart != null ? prevEnd - prevLineStart : Infinity;
      const effOverlap = Math.min(overlapMs, Math.max(0, prevLineDur - SHORT_LINE_MS));
      show = Math.max(show, prevEnd - effOverlap);
      show = Math.min(show, start - minLeadMs);
      if (show - prevEnd > MAX_DEAD_MS) show = Math.max(prevEnd + MAX_DEAD_MS, start - MAX_LEAD_MS);
    }
    show = Math.min(show, start);
    timing[i] = Math.max(0, show);
  }
  for (let i = 1; i < timing.length; i++) if (timing[i] != null && timing[i - 1] != null && timing[i] <= timing[i - 1]) timing[i] = timing[i - 1] + 1;
  return timing.map((t) => (t == null ? null : Math.round(t)));
}

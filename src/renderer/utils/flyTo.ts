/**
 * Brief "fly to target" affordance: clones a source element and animates the clone
 * toward a target element, giving a tactile cue when adding a hymn to a program or
 * sending it to present. Purely decorative — safe to call with missing elements.
 */
export function flyTo(source: HTMLElement | null, target: Element | null) {
  if (!source || !target) return;
  // Respect reduced-motion preferences.
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (from.width === 0 || to.width === 0) return;

  const ghost = source.cloneNode(true) as HTMLElement;
  ghost.classList.add('vea-fly-ghost');
  ghost.style.left = `${from.left}px`;
  ghost.style.top = `${from.top}px`;
  ghost.style.width = `${from.width}px`;
  ghost.style.height = `${from.height}px`;
  ghost.style.margin = '0';

  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  ghost.style.setProperty('--fly-dx', `${dx}px`);
  ghost.style.setProperty('--fly-dy', `${dy}px`);

  document.body.appendChild(ghost);
  ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
  // Safety net in case animationend never fires.
  window.setTimeout(() => ghost.remove(), 700);
}

import { useEffect, useRef } from 'react';
import type { EffectFrame, EffectKind } from '../../shared/types';
import { assetUrl } from '../lib/assetUrl';

/**
 * The overlay effect: a moving layer over the background and under the words.
 *
 * The built-in loops are drawn here rather than shipped as video, so there is
 * nothing to download, they are sharp at any projector resolution, and they
 * loop without a visible seam. An operator's own clip is blended with `screen`,
 * which makes black transparent: the common "snow on black" loops from the web
 * show only their snow.
 */
export function EffectLayer({
  effect,
  width,
  height,
}: {
  effect: EffectFrame;
  width: number;
  height: number;
}) {
  if (effect.kind === 'video') {
    if (!effect.src) return null;
    return (
      <video
        src={assetUrl(effect.src)}
        autoPlay
        loop
        muted
        playsInline
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          mixBlendMode: 'screen',
          pointerEvents: 'none',
        }}
      />
    );
  }
  return <Particles kind={effect.kind} width={width} height={height} />;
}

/** The built-in loops, in the order the gallery shows them. */
export const BUILT_IN_EFFECTS = [
  'snow',
  'sparkles',
  'baptism',
  'communion',
  'stars',
  'petals',
  'rays',
] as const satisfies readonly EffectKind[];

export type BuiltInEffect = (typeof BUILT_IN_EFFECTS)[number];

interface Particle {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
  /** Petals: spin; stars: whether it is one of the bright cross-shaped ones. */
  spin: number;
  hue: number;
}

interface Spec {
  count: number;
  /** `anywhere` scatters over the frame (first fill); otherwise enter from the edge. */
  spawn(w: number, h: number, s: number, anywhere: boolean): Particle;
  /** Move one particle; return false when it has left and should respawn. */
  step(p: Particle, dt: number, w: number, h: number): boolean;
  draw(ctx: CanvasRenderingContext2D, p: Particle, t: number, s: number): void;
  /** Painted under the particles every frame: glows and light. */
  under?(ctx: CanvasRenderingContext2D, t: number, w: number, h: number): void;
  /** Painted over the particles every frame. */
  over?(ctx: CanvasRenderingContext2D, t: number, w: number, h: number, s: number): void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

function base(w: number, h: number, depth = Math.random()): Particle {
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1,
    speed: 0,
    drift: 0,
    phase: Math.random() * TAU,
    alpha: 1,
    spin: 0,
    hue: depth,
  };
}

function glowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  core: string,
  mid: string,
  edge: string,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, core);
  g.addColorStop(0.25, mid);
  g.addColorStop(1, edge);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

/** Soft wedges of light from above the top edge, swaying slowly. */
function lightShafts(
  ctx: CanvasRenderingContext2D,
  t: number,
  w: number,
  h: number,
  rgb: string,
  strength: number,
  count: number,
) {
  const ox = w / 2;
  const oy = -h * 0.35;
  for (let i = 0; i < count; i++) {
    const spread = (i / (count - 1) - 0.5) * 1.5;
    const angle = spread + Math.sin(t * 0.13 + i * 1.7) * 0.06;
    const width = 0.05 + 0.03 * Math.sin(t * 0.2 + i);
    const pulse = 0.65 + 0.35 * Math.sin(t * 0.35 + i * 2.1);
    const len = h * 1.9;
    const g = ctx.createLinearGradient(ox, oy, ox + Math.sin(angle) * len, oy + Math.cos(angle) * len);
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(0.3, `rgba(${rgb},${strength * pulse})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.sin(angle - width) * len, oy + Math.cos(angle - width) * len);
    ctx.lineTo(ox + Math.sin(angle + width) * len, oy + Math.cos(angle + width) * len);
    ctx.closePath();
    ctx.fill();
  }
}

const SPECS: Record<BuiltInEffect, Spec> = {
  // Three depths: small, slow and faint at the back; large, quicker and
  // brighter at the front. That parallax is what makes it read as falling.
  snow: {
    count: 190,
    spawn(w, h, s, anywhere) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        y: anywhere ? Math.random() * h : -10 * s,
        r: (1.2 + d * 3.4) * s,
        speed: (22 + d * 58) * s,
        drift: (8 + Math.random() * 22) * s,
        alpha: 0.35 + d * 0.55,
      };
    },
    step(p, dt, _w, h) {
      p.y += p.speed * dt;
      return p.y < h + 10;
    },
    draw(ctx, p, t) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x + Math.sin(t * 0.6 + p.phase) * p.drift, p.y, p.r, 0, TAU);
      ctx.fill();
    },
  },

  sparkles: {
    count: 70,
    spawn(w, h, s, anywhere) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        y: anywhere ? Math.random() * h : h + 10 * s,
        r: (1.2 + d * 2.6) * s,
        speed: (8 + d * 18) * s,
        drift: (6 + Math.random() * 14) * s,
        alpha: 0.4 + d * 0.5,
      };
    },
    step(p, dt) {
      p.y -= p.speed * dt;
      return p.y > -10;
    },
    draw(ctx, p, t) {
      const x = p.x + Math.sin(t * 0.4 + p.phase) * p.drift;
      ctx.globalAlpha = p.alpha * (0.55 + 0.45 * Math.sin(t * 2.2 + p.phase * 3));
      glowDot(ctx, x, p.y, p.r * 4, 'rgba(255,244,214,1)', 'rgba(255,226,160,0.55)', 'rgba(255,210,130,0)');
    },
  },

  // Water: bubbles rising through blue light that ripples down from above.
  baptism: {
    count: 55,
    spawn(w, h, s, anywhere) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        y: anywhere ? Math.random() * h : h + 20 * s,
        r: (3 + d * d * 13) * s,
        speed: (18 + d * 46) * s,
        drift: (4 + Math.random() * 10) * s,
        alpha: 0.35 + d * 0.4,
      };
    },
    step(p, dt) {
      p.y -= p.speed * dt;
      return p.y > -20;
    },
    draw(ctx, p, t, s) {
      const x = p.x + Math.sin(t * 1.1 + p.phase) * p.drift;
      ctx.globalAlpha = p.alpha;
      ctx.strokeStyle = 'rgba(214,240,255,0.9)';
      ctx.lineWidth = Math.max(0.6, 1.1 * s);
      ctx.beginPath();
      ctx.arc(x, p.y, p.r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(180,225,255,0.12)';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, TAU);
      ctx.fill();
    },
    under(ctx, t, w, h) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(90,170,255,0.22)');
      g.addColorStop(0.6, 'rgba(40,110,200,0.06)');
      g.addColorStop(1, 'rgba(20,70,160,0.16)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      lightShafts(ctx, t, w, h, '170,215,255', 0.12, 7);
    },
  },

  // Warm, still light: a low golden glow and embers drifting up like candle smoke.
  communion: {
    count: 90,
    spawn(w, h, s, anywhere) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        y: anywhere ? Math.random() * h : h + 10 * s,
        r: (0.8 + d * 1.8) * s,
        speed: (6 + d * 14) * s,
        drift: (10 + Math.random() * 20) * s,
        alpha: 0.35 + d * 0.55,
      };
    },
    step(p, dt) {
      p.y -= p.speed * dt;
      return p.y > -10;
    },
    draw(ctx, p, t) {
      const x = p.x + Math.sin(t * 0.3 + p.phase) * p.drift;
      ctx.globalAlpha = p.alpha * (0.6 + 0.4 * Math.sin(t * 1.4 + p.phase * 2));
      glowDot(ctx, x, p.y, p.r * 5, 'rgba(255,214,150,1)', 'rgba(255,170,70,0.5)', 'rgba(230,120,40,0)');
    },
    under(ctx, t, w, h) {
      const pulse = 0.85 + 0.15 * Math.sin(t * 0.5);
      const g = ctx.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, h * 1.1);
      g.addColorStop(0, `rgba(255,170,80,${0.34 * pulse})`);
      g.addColorStop(0.5, `rgba(200,110,40,${0.12 * pulse})`);
      g.addColorStop(1, 'rgba(120,60,20,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      lightShafts(ctx, t, w, h, '255,215,150', 0.07, 5);
    },
  },

  // A night sky: stars that twinkle in place, now and then one that falls.
  stars: {
    count: 150,
    spawn(w, h, s) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        r: (0.6 + d * d * 1.8) * s,
        alpha: 0.4 + d * 0.6,
        spin: Math.random() < 0.06 ? 1 : 0,
      };
    },
    step() {
      return true;
    },
    draw(ctx, p, t) {
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (0.6 + p.hue) + p.phase));
      ctx.globalAlpha = p.alpha * tw;
      if (p.spin) {
        const arm = p.r * 9;
        ctx.strokeStyle = 'rgba(255,250,230,0.8)';
        ctx.lineWidth = Math.max(0.5, p.r * 0.5);
        ctx.beginPath();
        ctx.moveTo(p.x - arm, p.y);
        ctx.lineTo(p.x + arm, p.y);
        ctx.moveTo(p.x, p.y - arm);
        ctx.lineTo(p.x, p.y + arm);
        ctx.stroke();
        glowDot(ctx, p.x, p.y, p.r * 5, 'rgba(255,255,240,1)', 'rgba(255,240,200,0.5)', 'rgba(255,230,180,0)');
      } else {
        ctx.fillStyle = '#fffbf0';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
    },
    over(ctx, t, w, h, s) {
      // One falling star every seven seconds, crossing in under one.
      const cycle = 7;
      const k = (t % cycle) / 0.9;
      if (k > 1) return;
      const seed = Math.floor(t / cycle);
      const sx = (((seed * 9301 + 49297) % 233280) / 233280) * w * 0.6 + w * 0.1;
      const sy = (((seed * 4561 + 12345) % 233280) / 233280) * h * 0.3;
      const dx = 360 * s;
      const dy = 160 * s;
      const x = sx + dx * k;
      const y = sy + dy * k;
      const g = ctx.createLinearGradient(x - dx * 0.35, y - dy * 0.35, x, y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(255,255,255,0.9)');
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(x - dx * 0.35, y - dy * 0.35);
      ctx.lineTo(x, y);
      ctx.stroke();
    },
  },

  // Petals turning as they fall: weddings, Mother's Day, spring.
  petals: {
    count: 46,
    spawn(w, h, s, anywhere) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        y: anywhere ? Math.random() * h : -20 * s,
        r: (9 + d * 10) * s,
        speed: (26 + d * 40) * s,
        drift: (20 + Math.random() * 40) * s,
        alpha: 0.55 + d * 0.4,
        spin: rand(-1.2, 1.2),
        hue: Math.random(),
      };
    },
    step(p, dt, _w, h) {
      p.y += p.speed * dt;
      return p.y < h + 20;
    },
    draw(ctx, p, t) {
      const x = p.x + Math.sin(t * 0.5 + p.phase) * p.drift;
      const turn = t * p.spin + p.phase;
      ctx.save();
      ctx.translate(x, p.y);
      ctx.rotate(turn);
      ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(turn * 1.3)));
      ctx.globalAlpha = p.alpha;
      const light = p.hue > 0.6 ? 'rgba(255,246,248,1)' : 'rgba(255,200,214,1)';
      const deep = p.hue > 0.6 ? 'rgba(240,215,225,1)' : 'rgba(236,140,170,1)';
      const g = ctx.createLinearGradient(-p.r, 0, p.r, 0);
      g.addColorStop(0, deep);
      g.addColorStop(1, light);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-p.r, 0);
      ctx.quadraticCurveTo(0, -p.r * 0.8, p.r, 0);
      ctx.quadraticCurveTo(0, p.r * 0.8, -p.r, 0);
      ctx.fill();
      ctx.restore();
    },
  },

  // Light from above with dust turning in it: prayer, Resurrection, Pentecost.
  rays: {
    count: 60,
    spawn(w, h, s) {
      const d = Math.random();
      return {
        ...base(w, h, d),
        r: (0.7 + d * 1.4) * s,
        speed: (3 + d * 8) * s,
        drift: (10 + Math.random() * 30) * s,
        alpha: 0.25 + d * 0.5,
      };
    },
    step(p, dt, _w, h) {
      p.y += p.speed * dt * 0.4;
      return p.y < h + 10;
    },
    draw(ctx, p, t) {
      const x = p.x + Math.sin(t * 0.25 + p.phase) * p.drift;
      ctx.globalAlpha = p.alpha * (0.5 + 0.5 * Math.sin(t * 0.9 + p.phase));
      glowDot(ctx, x, p.y, p.r * 3, 'rgba(255,252,235,1)', 'rgba(255,245,210,0.5)', 'rgba(255,240,200,0)');
    },
    under(ctx, t, w, h) {
      ctx.globalAlpha = 1;
      const g = ctx.createRadialGradient(w / 2, -h * 0.1, 0, w / 2, -h * 0.1, h * 0.9);
      g.addColorStop(0, 'rgba(255,248,225,0.3)');
      g.addColorStop(1, 'rgba(255,248,225,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      lightShafts(ctx, t, w, h, '255,246,220', 0.16, 9);
    },
  },
};

function Particles({ kind, width, height }: { kind: EffectKind; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const spec = SPECS[kind as BuiltInEffect];
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!spec || !canvas || !ctx) return;

    // Sizes and speeds are written for the 1280-wide projector canvas; a
    // gallery thumbnail draws the same loop scaled down.
    // Floored, so the gallery's small tiles still show what the loop is.
    const s = Math.max(width / 1280, 0.55);
    const particles = Array.from({ length: spec.count }, () => spec.spawn(width, height, s, true));
    let frame = 0;
    let last = performance.now();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const draw = (now: number) => {
      // Capped so a backgrounded window does not jump every particle at once.
      const dt = reduced ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      spec.under?.(ctx, t, width, height);
      for (let i = 0; i < particles.length; i++) {
        if (!spec.step(particles[i], dt, width, height)) {
          particles[i] = spec.spawn(width, height, s, false);
        }
        spec.draw(ctx, particles[i], t, s);
      }
      spec.over?.(ctx, t, width, height, s);
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [kind, width, height]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
}

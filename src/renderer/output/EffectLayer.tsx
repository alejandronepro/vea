import { useEffect, useRef } from 'react';
import type { EffectFrame } from '../../shared/types';
import { assetUrl } from '../lib/assetUrl';

/**
 * The overlay effect: a moving layer over the background and under the words.
 *
 * Snow and sparkles are drawn here rather than shipped as video, so there is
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

interface Particle {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
  alpha: number;
}

const COUNT = { snow: 190, sparkles: 70 } as const;

function spawn(kind: 'snow' | 'sparkles', width: number, height: number, anywhere: boolean): Particle {
  // Three depths of snow: small, slow and faint at the back; large, quicker and
  // brighter at the front. That parallax is what makes it read as falling.
  const depth = Math.random();
  if (kind === 'snow') {
    return {
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -10,
      r: 1 + depth * 3.2,
      speed: 22 + depth * 58,
      drift: 8 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + depth * 0.55,
    };
  }
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : height + 10,
    r: 1.2 + depth * 2.6,
    speed: 8 + depth * 18,
    drift: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.4 + depth * 0.5,
  };
}

function Particles({
  kind,
  width,
  height,
}: {
  kind: 'snow' | 'sparkles';
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const particles = Array.from({ length: COUNT[kind] }, () => spawn(kind, width, height, true));
    let frame = 0;
    let last = performance.now();

    const draw = (now: number) => {
      // Capped so a backgrounded window does not jump every flake at once.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const time = now / 1000;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (kind === 'snow') {
          p.y += p.speed * dt;
          const x = p.x + Math.sin(time * 0.6 + p.phase) * p.drift;
          if (p.y > height + 10) particles[i] = spawn(kind, width, height, false);
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.y -= p.speed * dt;
          const x = p.x + Math.sin(time * 0.4 + p.phase) * p.drift;
          if (p.y < -10) particles[i] = spawn(kind, width, height, false);
          const twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + p.phase * 3);
          const glow = p.r * 4;
          const gradient = ctx.createRadialGradient(x, p.y, 0, x, p.y, glow);
          gradient.addColorStop(0, 'rgba(255, 244, 214, 1)');
          gradient.addColorStop(0.25, 'rgba(255, 226, 160, 0.55)');
          gradient.addColorStop(1, 'rgba(255, 210, 130, 0)');
          ctx.globalAlpha = p.alpha * twinkle;
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(x, p.y, glow, 0, Math.PI * 2);
          ctx.fill();
        }
      }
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
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    />
  );
}

import { clsx } from 'clsx';
import { Plus, X } from 'lucide-react';
import type { Asset, EffectKind } from '../../../shared/types';
import { assetUrl, baseName } from '../../lib/assetUrl';
import { t, type MessageKey } from '../../lib/i18n';
import { BUILT_IN_EFFECTS, EffectLayer } from '../../output/EffectLayer';
import { setEffect } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { Button, Chip, Empty, IconButton } from '../../ui';

/** Thumbnails draw the real loop at this size, scaled from the projector's. */
const THUMB_W = 384;
const THUMB_H = 216;

/**
 * Saved overlay loops, to reach for on the day.
 *
 * Each tile plays the loop over the background that is up right now, so the
 * operator sees what the room would see before choosing. One press puts it on
 * the screen and a second takes it off: the same as Black or the ticker.
 */
export function EffectsGallery({ compact = false }: { compact?: boolean }) {
  const effect = useSettings((s) => s.settings.effect);
  const assets = useLibrary((s) => s.assets);
  const loops = assets.filter((asset) => asset.kind === 'video' && asset.effect);

  const grid = compact
    ? 'grid grid-cols-[repeat(auto-fill,minmax(calc(150px*var(--ui-scale)),1fr))] gap-2.5'
    : 'grid grid-cols-[repeat(auto-fill,minmax(calc(208px*var(--ui-scale)),1fr))] gap-3';

  const isOn = (kind: EffectKind, assetId?: string) =>
    effect.show && effect.kind === kind && (kind !== 'video' || effect.assetId === assetId);

  const toggle = (kind: EffectKind, assetId?: string) =>
    setEffect(
      isOn(kind, assetId)
        ? { show: false }
        : { show: true, kind, ...(assetId ? { assetId } : {}) },
    );

  return (
    <div className={compact ? 'p-3' : 'min-h-0 flex-1 overflow-y-auto p-3'}>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <header className="flex flex-col gap-0.5">
            <h2 className="label">{t(compact ? 'fondo.effect' : 'effects.builtIn')}</h2>
            <p className="text-small text-bone-faint">{t('effects.builtInHint')}</p>
          </header>
          <div className={grid}>
            {BUILT_IN_EFFECTS.map((kind) => (
              <EffectTile
                key={kind}
                name={t(`effect.${kind}` as MessageKey)}
                use={t(`effect.${kind}.use` as MessageKey)}
                on={isOn(kind)}
                onToggle={() => toggle(kind)}
              >
                <EffectLayer effect={{ kind }} width={THUMB_W} height={THUMB_H} />
              </EffectTile>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <header className="flex items-end gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 className="label">{t('effects.mine')}</h2>
              <p className="text-small text-bone-faint">{t('effects.mineHint')}</p>
            </div>
            <AddLoopButton />
          </header>
          {loops.length === 0 ? (
            <div className="rounded-panel border border-dashed border-ink-600">
              <Empty>{t('effects.mineEmpty')}</Empty>
            </div>
          ) : (
            <div className={grid}>
              {loops.map((asset) => (
                <LoopTile
                  key={asset.id}
                  asset={asset}
                  on={isOn('video', asset.id)}
                  onToggle={() => toggle('video', asset.id)}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LoopTile({ asset, on, onToggle }: { asset: Asset; on: boolean; onToggle(): void }) {
  const updateAsset = useLibrary((s) => s.updateAsset);
  return (
    <EffectTile
      name={asset.name}
      on={on}
      onToggle={onToggle}
      extra={
        <IconButton
          label={t('effects.removeLoop')}
          size="sm"
          tone="overlay"
          className="absolute right-1 top-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          onClick={() => {
            if (on) setEffect({ show: false });
            updateAsset(asset.id, { effect: false });
          }}
        >
          <X size={12} />
        </IconButton>
      }
    >
      <video
        src={assetUrl(asset.path)}
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 h-full w-full object-cover mix-blend-screen"
      />
    </EffectTile>
  );
}

/**
 * One loop, playing over the live background.
 *
 * On air it wears the on-air red, like every other control that is changing
 * what the room sees.
 */
function EffectTile({
  name,
  use,
  on,
  onToggle,
  extra,
  children,
}: {
  name: string;
  use?: string;
  on: boolean;
  onToggle(): void;
  extra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <figure
      className={clsx(
        'group relative overflow-hidden rounded-panel border bg-ink-850 transition-colors',
        on ? 'border-onair shadow-[0_0_0_1px_var(--onair)]' : 'border-ink-600 hover:border-ink-500',
      )}
    >
      <button
        type="button"
        aria-pressed={on}
        title={on ? t('effects.off') : name}
        onClick={onToggle}
        className="block w-full text-left"
      >
        <div className="relative aspect-video overflow-hidden">
          <Backdrop />
          {children}
          {on && (
            <div className="pointer-events-none absolute left-1.5 top-1.5">
              <Chip tone="live" className="bg-ink-900/80">
                {t('effects.onAir')}
              </Chip>
            </div>
          )}
        </div>
        <figcaption className="flex flex-col px-2.5 py-2">
          <span className="truncate text-base font-medium text-bone">{name}</span>
          {use && <span className="truncate text-small text-bone-faint">{use}</span>}
        </figcaption>
      </button>
      {extra}
    </figure>
  );
}

/** What is behind the slides now, so a loop is judged against the real picture. */
function Backdrop() {
  const backdrop = useOutput((s) => s.live.backdrop);
  const kind = useOutput((s) => s.live.backdropKind);
  if (backdrop && kind === 'image') {
    return (
      <img
        src={assetUrl(backdrop.src)}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full object-cover"
      />
    );
  }
  return (
    <div
      className="absolute inset-0"
      style={{ background: 'radial-gradient(120% 90% at 50% 0%, #22324f 0%, #0d1220 70%)' }}
    />
  );
}

/** Pick a video from disk and keep it in the gallery. */
function AddLoopButton() {
  const addAssets = useLibrary((s) => s.addAssets);
  const updateAsset = useLibrary((s) => s.updateAsset);
  return (
    <Button
      tone="outline"
      size="sm"
      icon={<Plus size={12} />}
      onClick={async () => {
        const files = await window.vea.pickFiles('video');
        for (const file of files) {
          const added = addAssets([{ path: file.path, name: baseName(file.path) }]);
          const id =
            added[0]?.id ?? useLibrary.getState().assets.find((a) => a.path === file.path)?.id;
          if (id) updateAsset(id, { effect: true });
        }
      }}
    >
      {t('effects.addLoop')}
    </Button>
  );
}

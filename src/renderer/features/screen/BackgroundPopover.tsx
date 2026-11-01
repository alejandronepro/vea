import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Ban, Monitor, Plus, Star, X } from 'lucide-react';
import type { Asset } from '../../../shared/types';
import { baseName } from '../../lib/assetUrl';
import { t } from '../../lib/i18n';
import { applyHouseBackground, showBackground } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { toast } from '../../state/uiStore';
import { Button, Chip, IconButton } from '../../ui';
import { Thumbnail } from '../assets/AssetBrowser';
import { EffectsGallery } from '../assets/EffectsGallery';
import { BACKGROUND_TEMPLATES, templatePreviewUrl } from '../../domain/backgroundTemplates';

/**
 * Everything behind the words, in one place.
 *
 * The background and the effect used to be set from four spots: a star on a
 * library tile, a button under Recursos, the Efectos tab, and the Efecto switch
 * on this bar. They are one question for the operator — what does the room see
 * behind the lyrics? — so they are answered from one panel that opens from the
 * bar, over whatever tab is up, and closes again.
 */
export function BackgroundPopover({ onClose }: { onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    // Outside presses close it, except on the button that opened it, which
    // toggles it itself.
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (ref.current?.contains(target) || target.closest('[data-fondo-toggle]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t('fondo.title')}
      className="rise fixed bottom-[calc(var(--transport)+8px)] right-3 z-40 flex max-h-[min(78vh,760px)] w-[min(720px,calc(100vw-24px))] flex-col overflow-hidden rounded-float border border-ink-600 bg-ink-800 shadow-lift"
    >
      <header className="rule-b flex h-10 shrink-0 items-center gap-2 px-3.5">
        <h2 className="text-mid font-semibold text-bone">{t('fondo.title')}</h2>
        <IconButton label={t('common.close')} size="sm" className="ml-auto" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <BackgroundSection />
        <TemplateSection />
        <div className="rule-t" />
        <EffectsGallery compact />
      </div>
    </div>
  );
}

/** The picture behind the words: now, and by default. */
function BackgroundSection() {
  const assets = useLibrary((s) => s.assets);
  const addAssets = useLibrary((s) => s.addAssets);
  const houseId = useSettings((s) => s.settings.houseBackgroundId);
  const updateSettings = useSettings((s) => s.update);
  const backdrop = useOutput((s) => s.live.backdrop);
  const setBackdrop = useOutput((s) => s.setBackdrop);
  const [busy, setBusy] = useState(false);

  const pictures = assets.filter((asset) => asset.kind === 'image' || asset.kind === 'video');

  const toggleHouse = (asset: Asset) => {
    const becoming = houseId !== asset.id;
    updateSettings({ houseBackgroundId: becoming ? asset.id : null });
    if (becoming) applyHouseBackground();
  };

  const importWallpaper = async () => {
    setBusy(true);
    try {
      const result = await window.vea.importWallpaper();
      if (!result.ok) {
        toast(t('assets.wallpaperMissing'), { tone: 'warn' });
        return;
      }
      const asset =
        addAssets([{ path: result.path, name: t('assets.wallpaper') }])[0] ??
        useLibrary.getState().assets.find((a) => a.path === result.path);
      if (!asset) return;
      updateSettings({ houseBackgroundId: asset.id });
      showBackground(asset);
      toast(t('assets.wallpaperDone'), { tone: 'good' });
    } finally {
      setBusy(false);
    }
  };

  const addPicture = async () => {
    const files = await window.vea.pickFiles('media');
    const added = addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
    const first = added.find((asset) => asset.kind === 'image' || asset.kind === 'video');
    if (first) showBackground(first);
  };

  return (
    <section className="flex flex-col gap-2 p-3">
      <header className="flex items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="label">{t('fondo.background')}</h2>
          <p className="text-small text-bone-faint">{t('fondo.backgroundHint')}</p>
        </div>
        <Button
          tone="outline"
          size="sm"
          icon={<Monitor size={12} />}
          title={t('assets.wallpaperHint')}
          disabled={busy}
          onClick={() => void importWallpaper()}
        >
          {t('assets.wallpaper')}
        </Button>
        <Button tone="outline" size="sm" icon={<Plus size={12} />} onClick={() => void addPicture()}>
          {t('fondo.addPicture')}
        </Button>
      </header>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(150px*var(--ui-scale)),1fr))] gap-2.5">
        <button
          type="button"
          aria-pressed={!backdrop}
          onClick={() => setBackdrop(null, null)}
          className={clsx(
            'group overflow-hidden rounded-panel border bg-ink-850 text-left transition-colors',
            !backdrop ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
          )}
        >
          <div className="flex aspect-video items-center justify-center bg-black text-bone-faint">
            <Ban size={18} />
          </div>
          <span className="block truncate px-2 py-1.5 text-small text-bone-soft">{t('fondo.none')}</span>
        </button>

        {pictures.map((asset) => {
          const now = backdrop?.src === asset.path;
          const house = houseId === asset.id;
          return (
            <figure
              key={asset.id}
              className={clsx(
                'group relative overflow-hidden rounded-panel border bg-ink-850 transition-colors',
                now ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
              )}
            >
              <button
                type="button"
                aria-pressed={now}
                title={t('assets.asBackdrop')}
                onClick={() => (now ? setBackdrop(null, null) : showBackground(asset))}
                className="block w-full text-left"
              >
                <div className="relative aspect-video bg-black">
                  <Thumbnail path={asset.path} kind={asset.kind} />
                  {(now || house) && (
                    <div className="pointer-events-none absolute left-1 top-1 flex gap-1">
                      {now && <Chip tone="signal" className="bg-ink-900/80">{t('fondo.now')}</Chip>}
                      {house && <Chip tone="stage" className="bg-ink-900/80">{t('fondo.house')}</Chip>}
                    </div>
                  )}
                </div>
                <span className="block truncate px-2 py-1.5 pr-8 text-small text-bone-soft" title={asset.name}>
                  {asset.name}
                </span>
              </button>
              <IconButton
                label={house ? t('assets.houseBackground') : t('assets.setHouse')}
                size="sm"
                className={clsx(
                  'absolute bottom-1 right-1',
                  house ? 'text-stage hover:text-stage' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
                )}
                onClick={() => toggleHouse(asset)}
              >
                <Star size={12} fill={house ? 'currentColor' : 'none'} />
              </IconButton>
            </figure>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The backgrounds that come with Vea.
 *
 * A new church opens the Fondo panel to a library with nothing in it. These
 * give it something to put up on the first Sabbath, and a picture for the
 * seasons the year brings round: the cross, Communion, a baptism.
 */
function TemplateSection() {
  const assets = useLibrary((s) => s.assets);
  const addAssets = useLibrary((s) => s.addAssets);
  const backdrop = useOutput((s) => s.live.backdrop);
  const [busy, setBusy] = useState<string | null>(null);

  const pick = async (id: string, name: string) => {
    setBusy(id);
    try {
      const result = await window.vea.installTemplateBackground(id);
      if (!result.ok) {
        toast(t('fondo.templateFailed'), { tone: 'warn' });
        return;
      }
      const asset =
        addAssets([{ path: result.path, name }])[0] ??
        useLibrary.getState().assets.find((a) => a.path === result.path);
      if (asset) showBackground(asset);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex flex-col gap-2 p-3 pt-1">
      <header className="flex flex-col gap-0.5">
        <h2 className="label">{t('fondo.templates')}</h2>
        <p className="text-small text-bone-faint">{t('fondo.templatesHint')}</p>
      </header>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(110px*var(--ui-scale)),1fr))] gap-2">
        {BACKGROUND_TEMPLATES.map((template) => {
          const name = t(template.name);
          const installed = assets.find((a) => isTemplatePath(a.path, template.id));
          const now = !!installed && backdrop?.src === installed.path;
          return (
            <button
              key={template.id}
              type="button"
              aria-pressed={now}
              disabled={busy !== null}
              data-template={template.id}
              title={name}
              onClick={() => (installed ? showBackground(installed) : void pick(template.id, name))}
              className={clsx(
                'group overflow-hidden rounded-panel border bg-ink-850 text-left transition-colors disabled:cursor-wait',
                now ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
              )}
            >
              <div className="relative aspect-video bg-black">
                <img
                  src={templatePreviewUrl(template.id)}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
                {now && (
                  <Chip tone="signal" className="pointer-events-none absolute left-1 top-1 bg-ink-900/80">
                    {t('fondo.now')}
                  </Chip>
                )}
              </div>
              <span className="block truncate px-2 py-1 text-small text-bone-soft">{name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** A template's copy lives at `<userData>/backgrounds/<id>.jpg`. */
function isTemplatePath(path: string, id: string): boolean {
  return path.replace(/\\/g, '/').endsWith(`/backgrounds/${id}.jpg`);
}

import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Ban, Monitor, Plus, X } from 'lucide-react';
import type { Asset } from '../../../shared/types';
import { baseName } from '../../lib/assetUrl';
import { t } from '../../lib/i18n';
import { importDesktopWallpaper, showBackground } from '../../state/actions';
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
        <div className="rule-t" />
        <EffectsGallery compact />
      </div>
    </div>
  );
}

/**
 * The picture behind the words, in one grid.
 *
 * It was two grids, Fondo and Plantillas, so a template once picked showed up
 * in both, each marked Ahora, and a second choice ("Usar de espera") decided
 * what showed when nothing was on screen. Now there is one choice: the picture
 * you tap is the background, now and the next time Vea opens.
 */
function BackgroundSection() {
  const assets = useLibrary((s) => s.assets);
  const addAssets = useLibrary((s) => s.addAssets);
  const updateSettings = useSettings((s) => s.update);
  const backdrop = useOutput((s) => s.live.backdrop);
  const setBackdrop = useOutput((s) => s.setBackdrop);
  const [busy, setBusy] = useState<string | null>(null);

  const isTemplate = (asset: Asset) => BACKGROUND_TEMPLATES.some((tpl) => isTemplatePath(asset.path, tpl.id));
  const pictures = assets.filter((asset) => (asset.kind === 'image' || asset.kind === 'video') && !isTemplate(asset));

  const use = (asset: Asset) => {
    updateSettings({ houseBackgroundId: asset.id, houseBackgroundOff: false, houseBackgroundAuto: false });
    showBackground(asset);
  };

  const clear = () => {
    updateSettings({ houseBackgroundId: null, houseBackgroundOff: true, houseBackgroundAuto: false });
    setBackdrop(null, null);
  };

  // The computer's wallpaper again: it may have changed since Vea copied it.
  const useWallpaper = async () => {
    setBusy('wallpaper');
    try {
      const asset = await importDesktopWallpaper();
      if (asset) showBackground(asset);
      else toast(t('assets.wallpaperMissing'), { tone: 'warn' });
    } finally {
      setBusy(null);
    }
  };

  const addPicture = async () => {
    const files = await window.vea.pickFiles('media');
    const added = addAssets(files.map((file) => ({ path: file.path, name: baseName(file.path) })));
    const first = added.find((asset) => asset.kind === 'image' || asset.kind === 'video');
    if (first) use(first);
  };

  const pickTemplate = async (id: string, name: string) => {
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
      if (asset) use(asset);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex flex-col gap-2 p-3">
      <header className="flex items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="label">{t('fondo.background')}</h2>
          <p className="text-small text-bone-faint">{t('fondo.backgroundHint')}</p>
        </div>
        <Button tone="outline" size="sm" icon={<Plus size={12} />} onClick={() => void addPicture()}>
          {t('fondo.addPicture')}
        </Button>
      </header>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(120px*var(--ui-scale)),1fr))] gap-2">
        <Tile now={!backdrop} name={t('fondo.none')} onClick={clear}>
          <div className="flex h-full items-center justify-center text-bone-faint">
            <Ban size={18} />
          </div>
        </Tile>

        <Tile now={false} name={t('fondo.wallpaperAgain')} disabled={busy !== null} data-wallpaper onClick={() => void useWallpaper()}>
          <div className="flex h-full items-center justify-center text-bone-faint" title={t('assets.wallpaperHint')}>
            <Monitor size={18} />
          </div>
        </Tile>

        {pictures.map((asset) => {
          const now = backdrop?.src === asset.path;
          return (
            <Tile key={asset.id} now={now} name={asset.name} onClick={() => (now ? clear() : use(asset))}>
              <Thumbnail path={asset.path} kind={asset.kind} />
            </Tile>
          );
        })}

        {BACKGROUND_TEMPLATES.map((template) => {
          const name = t(template.name);
          const installed = assets.find((a) => isTemplatePath(a.path, template.id));
          const now = !!installed && backdrop?.src === installed.path;
          return (
            <Tile
              key={template.id}
              now={now}
              name={name}
              disabled={busy !== null}
              data-template={template.id}
              onClick={() => (now ? clear() : installed ? use(installed) : void pickTemplate(template.id, name))}
            >
              <img
                src={templatePreviewUrl(template.id)}
                alt=""
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />
            </Tile>
          );
        })}
      </div>
    </section>
  );
}

/** One picture in the grid, ringed and marked Ahora while it is up. */
function Tile({
  now,
  name,
  disabled,
  onClick,
  children,
  ...rest
}: {
  now: boolean;
  name: string;
  disabled?: boolean;
  onClick(): void;
  children: React.ReactNode;
  'data-template'?: string;
  'data-wallpaper'?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={now}
      disabled={disabled}
      title={name}
      onClick={onClick}
      {...rest}
      className={clsx(
        'group overflow-hidden rounded-panel border bg-ink-850 text-left transition-colors disabled:cursor-wait',
        now ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
      )}
    >
      <div className="relative aspect-video bg-black">
        {children}
        {now && (
          <Chip tone="signal" solid className="pointer-events-none absolute left-1 top-1">
            {t('fondo.now')}
          </Chip>
        )}
      </div>
      <span className="block truncate px-2 py-1 text-small text-bone-soft">{name}</span>
    </button>
  );
}

/** A template's copy lives at `<userData>/backgrounds/<id>.jpg`. */
function isTemplatePath(path: string, id: string): boolean {
  return path.replace(/\\/g, '/').endsWith(`/backgrounds/${id}.jpg`);
}

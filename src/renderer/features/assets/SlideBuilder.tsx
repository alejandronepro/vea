import { useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  Ban,
  Copy,
  Film,
  Image as ImageIcon,
  LayoutTemplate,
  Play,
  Plus,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  CustomBackground,
  CustomLayout,
  CustomSlide,
  MessageAlign,
  OutputState,
  SlideSet,
} from '../../../shared/types';
import { customSlides, slideSetCue } from '../../domain/deck';
import {
  SLIDE_COLOURS,
  SLIDE_TEMPLATES,
  blankSlide,
  setFromTemplate,
  type SlideTemplate,
} from '../../domain/slideTemplates';
import { BACKGROUND_TEMPLATES, templatePreviewUrl } from '../../domain/backgroundTemplates';
import { pick } from '../../domain/messageTemplates';
import { addCueToService, sendCue } from '../../state/actions';
import { useLibrary } from '../../state/libraryStore';
import { useOutput } from '../../state/outputStore';
import { toast, usePreviewPick, useUi } from '../../state/uiStore';
import { CANVAS_HEIGHT, CANVAS_WIDTH, OutputCanvas } from '../../output/OutputCanvas';
import { StillMedia } from '../../output/slides/deckMedia';
import { baseName } from '../../lib/assetUrl';
import { reorder, uid } from '../../lib/util';
import { t, type MessageKey } from '../../lib/i18n';
import { Button, Dialog, Empty, Field, IconButton, Input, PanelBar, refusePointerFocus, Textarea } from '../../ui';
import { AddToProgram } from '../services/AddToProgram';
import { PickList, PickRow } from '../messages/PickList';
import { Thumbnail } from './AssetBrowser';

const LAYOUTS: { value: CustomLayout; label: MessageKey; icon: React.ReactNode }[] = [
  { value: 'title', label: 'builder.layoutTitle', icon: <Type size={14} /> },
  { value: 'title-text', label: 'builder.layoutTitleText', icon: <LayoutTemplate size={14} /> },
  { value: 'image-text', label: 'builder.layoutImageText', icon: <ImageIcon size={14} /> },
  { value: 'image', label: 'builder.layoutImage', icon: <ImageIcon size={14} /> },
  { value: 'video', label: 'builder.layoutVideo', icon: <Film size={14} /> },
];

const TEXT_COLOURS: { value: string | null; label: MessageKey; swatch: string }[] = [
  { value: null, label: 'messages.colourTheme', swatch: 'var(--bone)' },
  { value: '#FFFFFF', label: 'builder.white', swatch: '#FFFFFF' },
  { value: '#F2D27A', label: 'builder.gold', swatch: '#F2D27A' },
  { value: '#111111', label: 'builder.black', swatch: '#111111' },
];

/** Which picture the picker is choosing. */
type Picking = { what: 'background' } | { what: 'media'; video: boolean } | null;

/**
 * Recursos › Diapositivas: slides an operator makes for an occasion.
 *
 * Laid out like the message composer — the list to pick from on the left, the
 * thing being made in the middle — so it reads as the same tool. A set is
 * saved as it is edited; there is no Guardar to forget before the service.
 */
export function SlideBuilder() {
  const sets = useLibrary((s) => s.slideSets);
  const saveSlideSet = useLibrary((s) => s.saveSlideSet);
  const removeSlideSet = useLibrary((s) => s.removeSlideSet);
  const openId = useUi((s) => s.panels.assets.setId ?? null);
  const setPanel = useUi((s) => s.setPanel);
  const open = sets.find((set) => set.id === openId) ?? null;
  const [busy, setBusy] = useState<string | null>(null);

  const openSet = (id: string | null) => setPanel('assets', { setId: id ?? undefined });

  const create = async (template: SlideTemplate | null) => {
    setBusy(template?.id ?? 'blank');
    try {
      let path: string | null = null;
      if (template?.background) {
        const result = await window.vea.installTemplateBackground(template.background).catch(() => null);
        if (result?.ok) path = result.path;
      }
      const set = setFromTemplate(template, path);
      saveSlideSet(set);
      openSet(set.id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <PickList
        savedCount={sets.length}
        emptySaved={t('builder.savedEmpty')}
        templates={
          <>
            <PickRow
              name={t('builder.blank')}
              detail={t('builder.blankDetail')}
              picture={<span className="flex h-[40.5px] w-[72px] shrink-0 items-center justify-center rounded-[2px] border border-dashed border-ink-500 text-bone-faint"><Plus size={14} /></span>}
              onPick={() => void create(null)}
            />
            {SLIDE_TEMPLATES.map((template) => (
              <PickRow
                key={template.id}
                name={pick(template.name)}
                detail={`${template.slides.length} ${t('builder.slides')}`}
                picture={<TemplatePicture template={template} />}
                onPick={() => (busy ? undefined : void create(template))}
              />
            ))}
          </>
        }
        saved={sets.map((set) => (
          <PickRow
            key={set.id}
            name={set.name}
            detail={`${set.slides.length} ${t('builder.slides')}`}
            active={set.id === openId}
            picture={<SetPicture set={set} />}
            onPick={() => openSet(set.id)}
            actions={
              <IconButton
                label={t('common.send')}
                size="sm"
                className="reveal"
                onClick={() => void sendCue(slideSetCue(set))}
              >
                <Play size={11} />
              </IconButton>
            }
          />
        ))}
      />

      {open ? (
        <SetEditor
          key={open.id}
          set={open}
          onChange={saveSlideSet}
          onDuplicate={() => {
            const now = new Date().toISOString();
            const copy: SlideSet = {
              ...open,
              id: uid('set'),
              name: `${open.name} (${t('builder.copy')})`,
              slides: open.slides.map((slide) => ({ ...slide, id: uid('sld') })),
              createdAt: now,
              updatedAt: now,
            };
            saveSlideSet(copy);
            openSet(copy.id);
          }}
          onDelete={() => {
            removeSlideSet(open.id);
            openSet(null);
          }}
        />
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">
          <Empty icon={<LayoutTemplate size={22} />}>{t('builder.empty')}</Empty>
        </div>
      )}
    </div>
  );
}

function SetEditor({
  set,
  onChange,
  onDuplicate,
  onDelete,
}: {
  set: SlideSet;
  onChange(set: SlideSet): void;
  onDuplicate(): void;
  onDelete(): void;
}) {
  const [index, setIndex] = useState(0);
  const [picking, setPicking] = useState<Picking>(null);
  const at = Math.min(index, set.slides.length - 1);
  const slide = set.slides[at];
  usePreviewPick('assets', { cue: slideSetCue(set), slideIndex: at }, JSON.stringify([set, at]));

  const update = (patch: Partial<SlideSet>) => onChange({ ...set, ...patch });
  const updateSlide = (patch: Partial<CustomSlide>) =>
    update({ slides: set.slides.map((item, i) => (i === at ? { ...item, ...patch } : item)) });

  const addSlide = () => {
    // A new slide wears the same background as the one it follows: a set for
    // one occasion looks like one set.
    const next = { ...blankSlide(slide.background), layout: 'title-text' as const };
    const slides = [...set.slides];
    slides.splice(at + 1, 0, next);
    update({ slides });
    setIndex(at + 1);
  };

  const removeSlide = () => {
    if (set.slides.length <= 1) return;
    update({ slides: set.slides.filter((_, i) => i !== at) });
    setIndex(Math.max(0, at - 1));
  };

  const move = (to: number) => {
    if (to < 0 || to >= set.slides.length) return;
    update({ slides: reorder(set.slides, at, to) });
    setIndex(to);
  };

  const setBackground = (background: CustomBackground) => updateSlide({ background });
  const backgroundToAll = () =>
    update({ slides: set.slides.map((item) => ({ ...item, background: slide.background })) });

  const needsMedia = slide.layout === 'image-text' || slide.layout === 'image' || slide.layout === 'video';
  const isVideo = slide.layout === 'video';

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-slide-builder>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="flex items-center gap-2">
          <Input
            value={set.name}
            onChange={(event) => update({ name: event.target.value })}
            onBlur={() => !set.name.trim() && update({ name: t('builder.untitled') })}
            aria-label={t('builder.name')}
            className="!text-mid font-semibold"
          />
          <IconButton label={t('builder.duplicate')} onClick={onDuplicate}>
            <Copy size={13} />
          </IconButton>
          <IconButton label={t('builder.deleteSet')} tone="danger" onClick={onDelete}>
            <Trash2 size={13} />
          </IconButton>
        </div>

        {/* The set, left to right, in the order it will be shown. */}
        <div className="flex shrink-0 items-start gap-2 overflow-x-auto pb-1" data-filmstrip>
          {set.slides.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={refusePointerFocus}
              onClick={() => setIndex(i)}
              aria-pressed={i === at}
              title={`${t('slides.slide')} ${i + 1}`}
              className="flex shrink-0 flex-col items-start gap-1"
            >
              <span
                className={clsx(
                  'block rounded-[2px] p-[2px]',
                  i === at ? 'bg-signal' : 'bg-transparent hover:bg-ink-600',
                )}
              >
                <Frame set={set} index={i} width={112} />
              </span>
              <span className={clsx('num text-micro', i === at ? 'text-signal' : 'text-bone-faint')}>{i + 1}</span>
            </button>
          ))}
          <button
            type="button"
            onMouseDown={refusePointerFocus}
            onClick={addSlide}
            className="flex h-[67px] w-[116px] shrink-0 flex-col items-center justify-center gap-1 rounded-[2px] border border-dashed border-ink-500 text-small text-bone-dim hover:border-signal hover:text-signal"
          >
            <Plus size={14} />
            {t('builder.addSlide')}
          </button>
        </div>

        <div className="shrink-0 overflow-hidden rounded-control border border-ink-600" data-slide-ribbon>
          <div className="flex flex-wrap items-stretch gap-x-5 gap-y-2.5 bg-ink-850 px-3 py-2.5">
            <Group label={t('builder.layout')}>
              {LAYOUTS.map((layout) => (
                <button
                  key={layout.value}
                  type="button"
                  onMouseDown={refusePointerFocus}
                  onClick={() => updateSlide({ layout: layout.value })}
                  aria-pressed={slide.layout === layout.value}
                  className={clsx(
                    'flex h-7 items-center gap-1.5 rounded-control border px-2 text-small transition-colors',
                    slide.layout === layout.value
                      ? 'border-signal-edge bg-signal-soft text-signal'
                      : 'border-transparent text-bone-dim hover:bg-ink-700 hover:text-bone',
                  )}
                >
                  {layout.icon}
                  {t(layout.label)}
                </button>
              ))}
            </Group>

            {!isVideo && (
              <Group label={t('builder.background')}>
                <Button tone="outline" size="sm" onClick={() => setPicking({ what: 'background' })}>
                  <BackgroundSwatch background={slide.background} />
                  {t('builder.change')}
                </Button>
                {set.slides.length > 1 && (
                  <Button tone="quiet" size="sm" onClick={backgroundToAll}>
                    {t('builder.toAll')}
                  </Button>
                )}
              </Group>
            )}

            {!isVideo && (
              <Group label={t('messages.align')}>
                {(
                  [
                    ['left', AlignLeft, t('messages.alignLeft')],
                    ['center', AlignCenter, t('messages.alignCenter')],
                    ['right', AlignRight, t('messages.alignRight')],
                  ] as const
                ).map(([value, Icon, label]) => (
                  <Tool
                    key={value}
                    active={slide.align === value}
                    onClick={() => updateSlide({ align: value as MessageAlign })}
                    label={label}
                  >
                    <Icon size={14} />
                  </Tool>
                ))}
              </Group>
            )}

            {!isVideo && (
              <Group label={t('messages.colour')}>
                {TEXT_COLOURS.map((colour) => (
                  <button
                    key={colour.label}
                    type="button"
                    title={t(colour.label)}
                    aria-label={t(colour.label)}
                    aria-pressed={slide.textColor === colour.value}
                    onMouseDown={refusePointerFocus}
                    onClick={() => updateSlide({ textColor: colour.value })}
                    className={clsx(
                      'flex h-7 w-6 items-center justify-center rounded-control border-2 transition-colors',
                      slide.textColor === colour.value ? 'border-signal' : 'border-transparent',
                    )}
                  >
                    <span
                      className="block h-3.5 w-3.5 rounded-full border border-ink-500"
                      style={{ background: colour.swatch }}
                    />
                  </button>
                ))}
              </Group>
            )}

            <div className="ml-auto flex items-center gap-0.5 pl-1">
              <IconButton label={t('builder.moveLeft')} size="sm" disabled={at === 0} onClick={() => move(at - 1)}>
                <ArrowLeft size={12} />
              </IconButton>
              <IconButton
                label={t('builder.moveRight')}
                size="sm"
                disabled={at === set.slides.length - 1}
                onClick={() => move(at + 1)}
              >
                <ArrowRight size={12} />
              </IconButton>
              <IconButton
                label={t('builder.removeSlide')}
                size="sm"
                tone="danger"
                disabled={set.slides.length <= 1}
                onClick={removeSlide}
              >
                <Trash2 size={12} />
              </IconButton>
            </div>
          </div>
        </div>

        {/* The words beside the slide they make, so typing and seeing happen
            in one glance rather than a scroll apart. */}
        <div className="flex shrink-0 flex-wrap items-start gap-4">
          <div className="flex min-w-[240px] flex-[1_1_240px] flex-col gap-3">
            {!isVideo && (
              <Field label={t('builder.title')}>
                <Input
                  value={slide.title}
                  onChange={(event) => updateSlide({ title: event.target.value })}
                  placeholder={t('builder.titlePlaceholder')}
                />
              </Field>
            )}
            {!isVideo && (
              <Field label={t('builder.text')}>
                <Textarea
                  rows={5}
                  value={slide.text}
                  onChange={(event) => updateSlide({ text: event.target.value })}
                  placeholder={
                    slide.layout === 'title' ? t('builder.subtitlePlaceholder') : t('builder.textPlaceholder')
                  }
                />
              </Field>
            )}
            {needsMedia && (
              <Field label={isVideo ? t('builder.video') : t('builder.picture')}>
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-base text-bone-soft">
                    {slide.media ? baseName(slide.media) : t('builder.noneChosen')}
                  </span>
                  <Button
                    tone="outline"
                    icon={isVideo ? <Film size={12} /> : <ImageIcon size={12} />}
                    onClick={() => setPicking({ what: 'media', video: isVideo })}
                  >
                    {t('builder.choose')}
                  </Button>
                </div>
              </Field>
            )}
          </div>
          <div className="min-w-[320px] flex-[1.6_1_320px]">
            <Preview set={set} index={at} />
          </div>
        </div>
      </div>

      <PanelBar
        actions={
          <>
            <AddToProgram onAdd={() => addCueToService(slideSetCue(set))} />
            <Button tone="solid" icon={<Play size={12} />} onClick={() => void sendCue(slideSetCue(set), at)}>
              {t('common.send')}
            </Button>
          </>
        }
      >
        <span className="text-small text-bone-faint">{t('builder.autosaved')}</span>
      </PanelBar>

      {picking && (
        <PicturePicker
          picking={picking}
          current={picking.what === 'background' ? slide.background : null}
          onClose={() => setPicking(null)}
          onBackground={(background) => {
            setBackground(background);
            setPicking(null);
          }}
          onMedia={(path) => {
            updateSlide({ media: path });
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

/** Pictures, videos and colours to put on a slide, in one dialog. */
function PicturePicker({
  picking,
  current,
  onClose,
  onBackground,
  onMedia,
}: {
  picking: NonNullable<Picking>;
  current: CustomBackground | null;
  onClose(): void;
  onBackground(background: CustomBackground): void;
  onMedia(path: string): void;
}) {
  const assets = useLibrary((s) => s.assets);
  const addAssets = useLibrary((s) => s.addAssets);
  const [busy, setBusy] = useState<string | null>(null);
  const forBackground = picking.what === 'background';
  const wantVideo = picking.what === 'media' && picking.video;
  const files = assets.filter((asset) =>
    forBackground ? asset.kind === 'image' || asset.kind === 'video' : asset.kind === (wantVideo ? 'video' : 'image'),
  );

  const choosePath = (path: string, kind: 'image' | 'video') => {
    if (forBackground) onBackground({ kind, src: path });
    else onMedia(path);
  };

  const fromComputer = async () => {
    const picked = await window.vea.pickFiles(forBackground ? 'media' : wantVideo ? 'video' : 'image');
    if (!picked.length) return;
    addAssets(picked.map((file) => ({ path: file.path, name: baseName(file.path) })));
    const file = picked[0].path;
    const kind = /\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(file) ? 'video' : 'image';
    choosePath(file, kind);
  };

  const useTemplate = async (id: string) => {
    setBusy(id);
    try {
      const result = await window.vea.installTemplateBackground(id).catch(() => null);
      if (!result?.ok) {
        toast(t('fondo.templateFailed'), { tone: 'warn' });
        return;
      }
      choosePath(result.path, 'image');
    } finally {
      setBusy(null);
    }
  };

  const isNow = (test: (bg: CustomBackground) => boolean) => !!current && test(current);
  const tile = (now: boolean) =>
    clsx(
      'relative aspect-video overflow-hidden rounded-control border bg-black transition-colors',
      now ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
    );

  return (
    <Dialog
      open
      onClose={onClose}
      width={620}
      title={forBackground ? t('builder.pickBackground') : wantVideo ? t('builder.pickVideo') : t('builder.pickPicture')}
    >
      <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto" data-picture-picker>
        {forBackground && (
          <section className="flex flex-col gap-2">
            <h3 className="label">{t('builder.colours')}</h3>
            <div className="grid grid-cols-7 gap-2">
              <button
                type="button"
                title={t('builder.houseBackground')}
                className={tile(isNow((bg) => bg.kind === 'none'))}
                onClick={() => onBackground({ kind: 'none' })}
              >
                <span className="absolute inset-0 flex items-center justify-center text-bone-faint">
                  <Ban size={16} />
                </span>
              </button>
              {SLIDE_COLOURS.map((colour) => (
                <button
                  key={colour.value}
                  type="button"
                  title={pick(colour.label)}
                  className={tile(isNow((bg) => bg.kind === 'color' && bg.color === colour.value))}
                  style={{ background: colour.value }}
                  onClick={() => onBackground({ kind: 'color', color: colour.value })}
                />
              ))}
            </div>
            <p className="text-small text-bone-faint">{t('builder.houseHint')}</p>
          </section>
        )}

        {forBackground && (
          <section className="flex flex-col gap-2">
            <h3 className="label">{t('builder.veaBackgrounds')}</h3>
            <div className="grid grid-cols-4 gap-2">
              {BACKGROUND_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  disabled={busy !== null}
                  title={t(template.name)}
                  className={tile(
                    isNow((bg) => bg.kind === 'image' && !!bg.src?.replace(/\\/g, '/').endsWith(`/backgrounds/${template.id}.jpg`)),
                  )}
                  onClick={() => void useTemplate(template.id)}
                >
                  <img src={templatePreviewUrl(template.id)} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <header className="flex items-center gap-2">
            <h3 className="label flex-1">{t('builder.yourFiles')}</h3>
            <Button tone="outline" size="sm" icon={<Plus size={12} />} onClick={() => void fromComputer()}>
              {t('builder.fromComputer')}
            </Button>
          </header>
          {files.length === 0 ? (
            <p className="text-small text-bone-faint">{t('builder.noFiles')}</p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {files.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  title={asset.name}
                  className={tile(isNow((bg) => bg.src === asset.path))}
                  onClick={() => choosePath(asset.path, asset.kind === 'video' ? 'video' : 'image')}
                >
                  <Thumbnail path={asset.path} kind={asset.kind} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
}

/** The slide as the room will see it, at the size it will be read. */
function Preview({ set, index }: { set: SlideSet; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className="relative mx-auto w-full shrink-0"
      style={{ maxWidth: 'calc(56vh * 16 / 9)' }}
      data-slide-preview
    >
      <Frame set={set} index={index} width={width} edge />
    </div>
  );
}

/** One slide of a set drawn by the real projector canvas, at any width. */
function Frame({ set, index, width, edge }: { set: SlideSet; index: number; width: number; edge?: boolean }) {
  const live = useOutput((s) => s.live);
  const slide = customSlides(set)[index];
  if (!slide) return null;
  const state: OutputState = { ...live, black: false, freeze: false, ticker: undefined, effect: null, slide };
  return (
    <span
      className={clsx(
        'relative block overflow-hidden bg-black',
        edge && 'shadow-[inset_0_0_0_1px_var(--ink-600)]',
      )}
      style={{ width, height: (width * 9) / 16 }}
      aria-hidden
    >
      <span
        className="block"
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transform: `scale(${width / CANVAS_WIDTH})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        <StillMedia.Provider value>
          <OutputCanvas state={state} />
        </StillMedia.Provider>
      </span>
    </span>
  );
}

function SetPicture({ set }: { set: SlideSet }) {
  return (
    <span className="block shrink-0 overflow-hidden rounded-[2px] shadow-[inset_0_0_0_1px_var(--ink-600)]">
      <Frame set={set} index={0} width={72} />
    </span>
  );
}

/** A template's first slide, over its own picture. */
function TemplatePicture({ template }: { template: SlideTemplate }) {
  const [set] = useState(() => {
    const preview = setFromTemplate(template, null);
    return template.background
      ? {
          ...preview,
          slides: preview.slides.map((slide) => ({
            ...slide,
            background: { kind: 'image' as const, src: new URL(templatePreviewUrl(template.background!), location.href).href },
          })),
        }
      : preview;
  });
  return <SetPicture set={set} />;
}

/** A small picture of what is behind a slide, on the Fondo button. */
function BackgroundSwatch({ background }: { background: CustomBackground }) {
  const style: React.CSSProperties =
    background.kind === 'color'
      ? { background: background.color }
      : background.kind === 'none'
        ? { background: 'repeating-linear-gradient(45deg, var(--ink-600) 0 3px, transparent 3px 6px)' }
        : {};
  return (
    <span className="relative block h-3.5 w-6 overflow-hidden rounded-[2px] border border-ink-500" style={style}>
      {(background.kind === 'image' || background.kind === 'video') && background.src && (
        <span className="absolute inset-0">
          <Thumbnail path={background.src} kind={background.kind} />
        </span>
      )}
    </span>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-micro leading-none text-bone-faint">{label}</span>
      <div className="flex h-7 items-center gap-1">{children}</div>
    </div>
  );
}

function Tool({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick(): void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={refusePointerFocus}
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={clsx(
        'flex h-7 w-7 items-center justify-center rounded-control border transition-colors',
        active
          ? 'border-signal-edge bg-signal-soft text-signal'
          : 'border-transparent text-bone-dim hover:bg-ink-700 hover:text-bone',
      )}
    >
      {children}
    </button>
  );
}

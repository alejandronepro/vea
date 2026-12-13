import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Check, ChevronDown, Copy, Layers, Lightbulb, Palette, Play, Plus, RefreshCw, Settings2, ShieldCheck, Trash2, X } from 'lucide-react';
import { create } from 'zustand';
import type { FirewallInfo, FirewallRepair, StreamInfo } from '../../../shared/ipc';
import type { LowerThirdStyle, StreamSettings } from '../../../shared/types';
import {
  LOWER_THIRD_STYLES,
  LOWER_THIRD_CSS,
  MIN_OPACITY,
  STYLE_OPACITY,
  lowerThirdStyle,
  LOWER_THIRD_EXIT_MS,
  LOWER_THIRD_HEIGHT,
  LOWER_THIRD_WIDTH,
  lowerThirdMarkup,
  type LowerThirdFrame,
} from '../../../shared/lowerThird';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { useUi } from '../../state/uiStore';
import { useObs } from '../../state/obs';
import { putBandInScenes, useBandScenes } from '../../state/streamBand';
import { bandLook, streamFrame, useStreamCard, useStreamFrame } from '../../state/streamOverlay';
import { freshKey, uid } from '../../lib/util';
import { accentFixes, applyAccentFixes } from '../../lib/accents';
import { Button, Chip, Dialog, IconButton, Input, Toggle } from '../../ui';
import { t, type MessageKey } from '../../lib/i18n';

/** Shown in each design tile. */
const SAMPLE = { kind: 'card' as const, title: 'Pr. Daniel Rodríguez', subtitle: 'Predicador' };

/** Roles a church puts under a name most weeks. */
const ROLES = [
  'Predicador',
  'Primer anciano',
  'Anciano de turno',
  'Director de cantos',
  'Música especial',
  'Lectura bíblica',
  'Oración',
  'Escuela Sabática',
  'Historia para los niños',
  'Diáconos',
];

/** Cards that need no name, for the moments around the sermon. */
const IDEAS: { title: string; subtitle: string }[] = [
  { title: 'Bienvenidos', subtitle: 'Iglesia Adventista del Séptimo Día' },
  { title: 'Feliz sábado', subtitle: 'Gracias por adorar con nosotros' },
  { title: 'Escuela Sabática', subtitle: 'Estudio de la lección' },
  { title: 'Culto divino', subtitle: 'Sermón: «Una esperanza viva»' },
  { title: 'Diezmos y ofrendas', subtitle: '«Honra a Jehová con tus bienes» · Proverbios 3:9' },
  { title: 'Momento de oración', subtitle: 'Escriba su petición en el chat' },
  { title: 'Música especial', subtitle: 'Coro de jóvenes' },
  { title: 'Santa Cena', subtitle: '«Haced esto en memoria de mí» · Lucas 22:19' },
  { title: 'Bautismo', subtitle: 'Bienvenido a la familia de Dios' },
  { title: 'Gracias por acompañarnos', subtitle: 'Le esperamos el próximo sábado' },
];

/**
 * What the band would show while a name is typed and not yet up, for the
 * stream preview beside the lower thirds to draw over OBS's picture.
 */
export const useBandDraft = create<{ frame: LowerThirdFrame | null }>(() => ({ frame: null }));

/**
 * Transmisión, right column: lower thirds for the livestream.
 *
 * The stream sees the camera, not the projector, so it gets a band instead of
 * a full screen: a name card the operator puts up, or — while "follow" is on —
 * the hymn and the passage the room is reading. Everything here fits one
 * laptop screen: the name to put up, then the names saved from last week as
 * one-click rows. The suggestions for roles and the ready-made cards wait in
 * small menus; the look waits behind Diseño, since it is chosen once.
 */
export function LowerThirds() {
  const stream = useSettings((s) => s.settings.stream ?? DEFAULT_SETTINGS.stream!);
  const update = useSettings((s) => s.update);
  const setStream = (patch: Partial<StreamSettings>) => update({ stream: { ...stream, ...patch } });
  const [designing, setDesigning] = useState(false);

  const card = useStreamCard((s) => s.card);
  const showCard = useStreamCard((s) => s.showCard);
  const hideCard = useStreamCard((s) => s.hideCard);
  const [name, setName] = useState(card?.title ?? '');
  const [role, setRole] = useState(card?.subtitle ?? '');

  const live = useOutput((s) => s.live);
  const onStream = useStreamFrame();
  const typed = name.trim() || role.trim();
  const changed = !!card && (card.title !== name.trim() || card.subtitle !== role.trim());
  // While a name is being typed and not yet up, the preview shows it, marked as not shown.
  const draft = !card && typed ? streamFrame(live, { title: name, subtitle: role }, false, bandLook(stream)) : null;
  const draftKey = draft ? lowerThirdMarkup(draft) : '';
  useEffect(() => {
    useBandDraft.setState({ frame: draft });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => () => useBandDraft.setState({ frame: null }), []);

  const show = () => showCard({ title: name.trim(), subtitle: role.trim() });
  const save = () => {
    if (!typed) return;
    const exists = stream.names.some((n) => n.name === name.trim() && n.role === role.trim());
    if (exists) return;
    setStream({ names: [...stream.names, { id: uid('n'), name: name.trim(), role: role.trim() }] });
  };

  return (
    <section
      className="flex h-full min-h-0 flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5"
      data-lower-thirds
    >
      <header className="flex h-6 shrink-0 items-center gap-2">
        <h2 className="text-mid font-semibold text-bone">{t('stream.lowerThirds')}</h2>
        {draft ? (
          <Chip tone="stage">{t('stream.draft')}</Chip>
        ) : onStream.kind !== 'none' ? (
          // Red means the stream has it. Until the band is turned on for OBS
          // it is only a preview here, and the chip says so in grey.
          stream.enabled ? (
            <Chip tone="live">{t('stream.onAir')}</Chip>
          ) : (
            <Chip>{t('stream.previewOnly')}</Chip>
          )
        ) : null}
        <Button
          tone="outline"
          size="sm"
          className="ml-auto"
          icon={<Palette size={11} />}
          onClick={() => setDesigning(true)}
          data-design-open
        >
          {t('stream.design')}
        </Button>
      </header>

      <BandNotice />

      <div className="shrink-0 border-b border-ink-600 pb-1">
        <Toggle
          checked={stream.follow}
          onChange={(follow) => setStream({ follow })}
          label={t('stream.follow')}
          hint={t('stream.followShort')}
        />
      </div>

      <div className="flex shrink-0 flex-col gap-1.5" data-name-card>
        <h3 className="label">{t('stream.card')}</h3>
        <div className="flex gap-1.5">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('stream.namePlaceholder')}
            aria-label={t('stream.name')}
            title={t('stream.name')}
            maxLength={80}
            className="min-w-0 flex-1 font-semibold"
          />
          <div className="relative min-w-0 flex-1">
            <Input
              value={role}
              onChange={(event) => setRole(event.target.value)}
              placeholder={t('stream.rolePlaceholder')}
              aria-label={t('stream.role')}
              title={t('stream.role')}
              maxLength={120}
              className="w-full pr-8"
            />
            <PickMenu
              label={t('stream.roles')}
              className="absolute right-0.5 top-1/2 -translate-y-1/2"
              items={ROLES.map((r) => ({ key: r, title: r }))}
              onPick={(item) => setRole(item.title)}
              data-roles
            />
          </div>
        </div>
        <AccentHint
          name={name}
          role={role}
          onFix={() => {
            setName(applyAccentFixes(name));
            setRole(applyAccentFixes(role));
          }}
        />
        <div className="flex items-center gap-1.5">
          {card ? (
            <>
              {changed && (
                <Button tone="live" icon={<Check size={12} />} disabled={!typed} onClick={show}>
                  {t('stream.update')}
                </Button>
              )}
              <Button tone="outline" icon={<X size={12} />} onClick={hideCard}>
                {t('stream.hide')}
              </Button>
            </>
          ) : (
            <Button tone="solid" icon={<Play size={11} />} disabled={!typed} onClick={show}>
              {t('stream.show')}
            </Button>
          )}
          <PickMenu
            label={t('stream.ideas')}
            text={t('stream.ideasShort')}
            icon={<Lightbulb size={12} />}
            className="ml-auto"
            items={IDEAS.map((idea) => ({ key: idea.title, title: idea.title, sub: idea.subtitle }))}
            onPick={(item) => {
              setName(item.title);
              setRole(item.sub ?? '');
            }}
            data-ideas
          />
          <Button tone="outline" icon={<Plus size={12} />} disabled={!typed} onClick={save}>
            {t('stream.save')}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1">
        <h3 className="label shrink-0">
          {t('stream.saved')}
          {stream.names.length > 0 && <span className="font-normal normal-case text-bone-faint"> · {t('stream.savedOneClick')}</span>}
        </h3>
        {stream.names.length === 0 ? (
          <p className="text-small leading-snug text-bone-faint">{t('stream.savedEmpty')}</p>
        ) : (
          <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto" data-saved-names>
            {stream.names.map((entry) => {
              const up = card?.title === entry.name && card?.subtitle === entry.role;
              return (
                <li key={entry.id} className="group relative shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setName(entry.name);
                      setRole(entry.role);
                      if (!up) showCard({ title: entry.name, subtitle: entry.role });
                    }}
                    className={clsx(
                      'flex h-row w-full items-center gap-2 rounded-control border pl-2.5 pr-9 text-left transition-colors',
                      up && stream.enabled
                        ? 'border-onair-edge bg-onair-soft'
                        : 'border-transparent bg-ink-850 hover:border-ink-500 hover:bg-ink-750',
                    )}
                  >
                    {up && <span className="lamp h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />}
                    <span className={clsx('truncate text-base', up ? 'font-medium text-onair' : 'text-bone')}>{entry.name}</span>
                    {entry.role && <span className="truncate text-small text-bone-faint">{entry.role}</span>}
                    <span
                      className={clsx(
                        'ml-auto shrink-0 text-small',
                        up ? 'font-semibold text-onair' : 'text-bone-dim opacity-0 group-hover:opacity-100',
                      )}
                    >
                      {up ? t('stream.onAir') : t('stream.showShort')}
                    </span>
                  </button>
                  <IconButton
                    label={t('common.delete')}
                    size="sm"
                    tone="danger"
                    className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                    onClick={() => setStream({ names: stream.names.filter((n) => n.id !== entry.id) })}
                  >
                    <Trash2 size={12} />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <DesignDialog open={designing} onClose={() => setDesigning(false)} />
    </section>
  );
}

/** The band's look, chosen once: six animated designs and how solid the panel is, with the band playing above them. */
function DesignDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const stream = useSettings((s) => s.settings.stream ?? DEFAULT_SETTINGS.stream!);
  const update = useSettings((s) => s.update);
  const setStream = (patch: Partial<StreamSettings>) => update({ stream: { ...stream, ...patch } });
  const live = useOutput((s) => s.live);
  const onStream = useStreamFrame();
  // Bumped to play the band's entrance again after the look changes.
  const [replay, setReplay] = useState(0);
  const style = lowerThirdStyle(stream.style);
  const opacity = stream.opacity ?? STYLE_OPACITY[style];
  const setLook = (patch: Partial<StreamSettings>) => {
    setStream(patch);
    setReplay((n) => n + 1);
  };
  const frame =
    onStream.kind !== 'none' ? onStream : { ...SAMPLE, accent: live.theme.accentColor, style, opacity: stream.opacity };

  return (
    <Dialog open={open} onClose={onClose} title={t('stream.designTitle')} width={620}>
      <div className="flex flex-col gap-3" data-design-dialog>
        <LowerThirdPreview frame={frame} replay={replay} crop />
        <div className="grid grid-cols-3 gap-2">
          {LOWER_THIRD_STYLES.map((option) => (
            <StyleTile
              key={option}
              picked={style === option}
              option={option}
              onPick={() => setLook({ style: option })}
              frame={{ ...SAMPLE, accent: live.theme.accentColor, style: option, opacity: stream.opacity }}
            />
          ))}
        </div>
        {style !== 'minimo' && (
          <div className="flex items-center gap-3" data-opacity>
            <label htmlFor="lt-opacity" className="label w-[132px] shrink-0">
              {t('stream.opacity')}
            </label>
            <input
              id="lt-opacity"
              type="range"
              min={Math.round(MIN_OPACITY * 100)}
              max={100}
              step={2}
              value={Math.round(opacity * 100)}
              onChange={(event) => setStream({ opacity: Number(event.target.value) / 100 })}
              className="h-1 flex-1 cursor-pointer accent-[var(--signal)]"
            />
            <span className="num w-[44px] shrink-0 text-right text-small text-bone-dim">{Math.round(opacity * 100)}%</span>
            {stream.opacity !== undefined && (
              <button
                type="button"
                onClick={() => setStream({ opacity: undefined })}
                className="shrink-0 text-small text-bone-faint hover:text-bone"
              >
                {t('stream.opacityReset')}
              </button>
            )}
          </div>
        )}
        <div className="flex justify-end">
          <Button tone="solid" onClick={onClose}>
            {t('stream.designDone')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * A small menu of suggestions: an icon (or icon and word) that opens a list,
 * and closes on a pick, a click elsewhere or Escape.
 */
function PickMenu({
  label,
  text,
  icon,
  items,
  onPick,
  className,
  ...rest
}: {
  label: string;
  text?: string;
  icon?: React.ReactNode;
  items: { key: string; title: string; sub?: string }[];
  onPick(item: { key: string; title: string; sub?: string }): void;
  className?: string;
  [data: `data-${string}`]: unknown;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);

  return (
    <div ref={ref} className={clsx(!className?.includes('absolute') && 'relative', open && 'z-30', className)} {...rest}>
      {text ? (
        <Button tone="outline" icon={icon} aria-expanded={open} onClick={() => setOpen(!open)}>
          {text}
        </Button>
      ) : (
        <IconButton label={label} size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {icon ?? <ChevronDown size={13} />}
        </IconButton>
      )}
      {open && (
        <ul
          role="menu"
          aria-label={label}
          className="absolute right-0 top-full z-30 mt-1 max-h-[min(360px,60vh)] w-[280px] overflow-y-auto rounded-float border border-ink-500 bg-ink-750 py-1 shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
        >
          {items.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onPick(item);
                  setOpen(false);
                }}
                className="flex w-full flex-col px-3 py-1.5 text-left hover:bg-ink-700"
              >
                <span className="truncate text-base text-bone">{item.title}</span>
                {item.sub && <span className="truncate text-small text-bone-faint">{item.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * One design to pick. It plays its entrance when it appears and again when
 * the pointer comes over it, so the animation can be seen before choosing.
 */
function StyleTile({
  option,
  picked,
  frame,
  onPick,
}: {
  option: LowerThirdStyle;
  picked: boolean;
  frame: LowerThirdFrame;
  onPick(): void;
}) {
  const [replay, setReplay] = useState(0);
  return (
    <button
      type="button"
      aria-pressed={picked}
      data-style={option}
      onClick={onPick}
      onMouseEnter={() => setReplay((n) => n + 1)}
      className={clsx(
        'overflow-hidden rounded-panel border bg-ink-850 text-left transition-colors',
        picked ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
      )}
    >
      <LowerThirdPreview frame={frame} bare replay={replay} />
      <span className={clsx('block truncate px-2 py-1 text-small', picked ? 'font-semibold text-signal' : 'text-bone-soft')}>
        {t(`stream.style.${option}` as const)}
      </span>
    </button>
  );
}

/**
 * Words typed without their accent ("Rodriguez", "Musica"), offered fixed in
 * one press before the whole church at home reads them.
 */
function AccentHint({ name, role, onFix }: { name: string; role: string; onFix(): void }) {
  const fixes = [...accentFixes(name), ...accentFixes(role)];
  if (fixes.length === 0) return null;
  return (
    <div className="flex items-center gap-2 rounded-control border border-dashed border-ink-500 px-2.5 py-1" data-accent-hint>
      <p className="min-w-0 flex-1 truncate text-small text-bone-dim">
        {t('stream.accents')}{' '}
        {fixes.map((f, i) => (
          <span key={f.from}>
            {i > 0 && ' · '}
            <span className="font-semibold text-bone">{f.to}</span>
          </span>
        ))}
      </p>
      <Button tone="outline" size="sm" icon={<Check size={11} />} onClick={onFix}>
        {t('stream.accentsFix')}
      </Button>
    </div>
  );
}

/**
 * What still stands between the band and the stream, said where the band is
 * used. Vea serves the band by itself once OBS answers; what it cannot do
 * without being asked is change the operator's own OBS scenes, so when none
 * carries the band it offers to, in one press.
 */
function BandNotice() {
  const status = useObs((s) => s.status);
  const connected = status.state === 'connected';
  const carrying = useBandScenes((s) => s.scenes);
  const enabled = useSettings((s) => (s.settings.stream ?? DEFAULT_SETTINGS.stream!).enabled);
  const openSettings = useUi((s) => s.openSettings);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!connected) return null;
  if (!enabled) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-control border border-dashed border-ink-600 px-2.5 py-1.5">
        <p className="min-w-0 flex-1 text-small text-bone-dim">{t('stream.outputOff')}</p>
        <Button tone="outline" size="sm" icon={<Settings2 size={11} />} onClick={() => openSettings('stream')}>
          {t('stream.turnOn')}
        </Button>
      </div>
    );
  }
  if (carrying === null || carrying.length > 0 || status.scenes.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-control border border-dashed border-stage-edge px-2.5 py-1.5" data-band-notice>
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-small text-stage">{t('stream.notInScenes')}</p>
        <Button
          tone="outline"
          size="sm"
          icon={<Layers size={11} />}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            const r = await putBandInScenes(status.scenes);
            setBusy(false);
            setFailed(!r.ok);
          }}
        >
          {busy ? t('stream.adding') : t('stream.addToScenes')}
        </Button>
      </div>
      {failed && <p className="text-small text-onair">{t('stream.addFailed')}</p>}
    </div>
  );
}

/** Ajustes › Transmisión: turning the OBS page on, and the addresses to give OBS. */
export function LowerThirdsOutput({ here = false }: { here?: boolean }) {
  const stream = useSettings((s) => s.settings.stream ?? DEFAULT_SETTINGS.stream!);
  const update = useSettings((s) => s.update);
  return <OutputBox stream={stream} here={here} onChange={(patch) => update({ stream: { ...stream, ...patch } })} />;
}

function OutputBox({
  stream,
  here,
  onChange,
}: {
  stream: StreamSettings;
  /** OBS is on this computer: the network address is not needed, so it is offered only to turn it off. */
  here: boolean;
  onChange(patch: Partial<StreamSettings>): void;
}) {
  const [info, setInfo] = useState<StreamInfo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const look = () =>
      void window.vea
        .streamInfo()
        .then((next) => alive && setInfo(next))
        .catch(() => {});
    look();
    const id = setInterval(look, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  const apply = async (patch: Partial<StreamSettings>) => {
    const next = { ...stream, ...patch };
    // The network address needs a key; make one the first time it is asked for.
    if (next.lan && !next.key) next.key = freshKey();
    onChange({ enabled: next.enabled, lan: next.lan, key: next.key });
    setInfo(await window.vea.setStreamEnabled(next.enabled, { lan: !!next.lan, key: next.key ?? '' }));
  };

  const connected = (info?.viewers ?? 0) > 0;

  const address = (label: string, url: string) => (
    <div className="flex flex-col gap-1">
      <span className="text-micro text-bone-faint">{label}</span>
      <div className="flex items-center gap-2">
        <code className="selectable num min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone" title={url}>
          {url}
        </code>
        <Button
          tone="outline"
          icon={copied === url ? <Check size={12} /> : <Copy size={12} />}
          onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(url))}
        >
          {copied === url ? t('stream.copied') : t('stream.copy')}
        </Button>
      </div>
    </div>
  );

  return (
    <section className="flex flex-col gap-2 rounded-panel border border-ink-600 bg-ink-800 p-2.5">
      <header className="flex h-5 items-center gap-2">
        <h2 className="label truncate">{t('stream.output')}</h2>
        {info?.enabled && (
          <Chip tone={connected ? 'signal' : 'quiet'} className="ml-auto">
            {connected ? t('stream.connected') : t('stream.waiting')}
          </Chip>
        )}
      </header>
      <Toggle checked={stream.enabled} onChange={(enabled) => void apply({ enabled })} label={t('stream.enable')} />
      {stream.enabled && (!here || stream.lan) && (
        <Toggle
          checked={!!stream.lan}
          onChange={(lan) => void apply({ lan })}
          label={t('stream.lan')}
          hint={t('stream.lanHint')}
        />
      )}
      {info?.enabled && info.url && (
        <>
          {address(t('stream.thisPc'), info.url)}
          {info.lan &&
            (info.lanUrls.length > 0 ? (
              <>
                {address(t('stream.otherPc'), info.lanUrls[0])}
                <Button
                  tone="quiet"
                  size="sm"
                  className="self-start"
                  icon={<RefreshCw size={11} />}
                  title={t('stream.newKeyHint')}
                  onClick={() => void apply({ key: freshKey() })}
                >
                  {t('stream.newKey')}
                </Button>
                <FirewallFix />
              </>
            ) : (
              <p className="text-small text-stage">{t('stream.noNetwork')}</p>
            ))}
          <p className="text-small leading-snug text-bone-faint">{t('stream.outputHint')}</p>
        </>
      )}
      {stream.enabled && info && !info.enabled && (
        <p className="text-small leading-snug text-onair">
          {t('stream.failed')}
          {info.error ? `: ${info.error}` : ''}
        </p>
      )}
    </section>
  );
}

/**
 * The first time Vea serves to the network, Windows (or macOS) asks about the
 * firewall. If someone closes that window without allowing, OBS on the other
 * computer shows nothing and nobody can tell why. This says how it stands and
 * puts it right, through the administrator prompt.
 */
function FirewallFix() {
  const [info, setInfo] = useState<FirewallInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FirewallRepair['result'] | null>(null);

  useEffect(() => {
    let alive = true;
    void window.vea
      .firewallStatus()
      .then((next) => alive && setInfo(next))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!info || info.platform === 'other') return null;

  const repair = async () => {
    setBusy(true);
    setResult(null);
    try {
      const out = await window.vea.firewallRepair();
      setInfo(out.info);
      setResult(out.result);
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  const state =
    info.state === 'blocked' && info.blockAll ? 'blockAll' : info.state;
  const good = info.state === 'open' || info.state === 'off';
  return (
    <div className="flex flex-col gap-1.5 rounded-control border border-ink-600 bg-ink-850 p-2" data-firewall={info.state}>
      <div className="flex items-center gap-2">
        <span className="text-micro text-bone-faint">{t('firewall.title')}</span>
        <span className={clsx('text-small', good ? 'text-bone' : 'text-stage')}>{t(`firewall.${state}` as MessageKey)}</span>
      </div>
      {info.state !== 'off' && (
        <>
          <p className="text-small leading-snug text-bone-faint">
            {t(info.platform === 'win' ? 'firewall.hintWin' : 'firewall.hintMac')}
          </p>
          <Button tone="outline" size="sm" className="self-start" icon={<ShieldCheck size={12} />} disabled={busy} onClick={() => void repair()}>
            {busy ? t('firewall.working') : t('firewall.repair')}
          </Button>
        </>
      )}
      {result && result !== 'unsupported' && (
        <p className={clsx('text-small leading-snug', result === 'done' ? 'text-bone' : 'text-stage')}>{t(`firewall.${result}` as MessageKey)}</p>
      )}
    </div>
  );
}


/**
 * The band as OBS paints it, over a checkerboard that stands for the camera:
 * the same markup and CSS as the page OBS loads, scaled down.
 */
/**
 * `bare` is the design tile: no frame, and closer in on the bottom of the
 * picture, where the band is, so the template can be told apart at that size.
 */
export function LowerThirdPreview({
  frame,
  bare,
  crop,
  overlay,
  replay = 0,
}: {
  frame: LowerThirdFrame;
  bare?: boolean;
  /** Drawn over another picture (OBS's): no checkerboard, no frame, filling its parent. */
  overlay?: boolean;
  /** Only the lower part of the picture, where the band is. */
  crop?: boolean;
  replay?: number;
}) {
  const zoom = bare ? 1.8 : 1;
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale((entry.contentRect.width / LOWER_THIRD_WIDTH) * zoom));
    observer.observe(node);
    return () => observer.disconnect();
  }, [zoom]);

  const html = lowerThirdMarkup(frame);

  return (
    <div
      ref={ref}
      className={clsx(
        'w-full shrink-0 overflow-hidden',
        overlay ? 'pointer-events-none absolute inset-0' : 'relative',
        !bare && !overlay && 'shadow-[inset_0_0_0_1px_var(--ink-600)]',
      )}
      style={overlay ? undefined : {
        aspectRatio: bare ? '16 / 6' : crop ? '16 / 5' : '16 / 9',
        backgroundColor: '#2a2624',
        backgroundImage:
          'linear-gradient(45deg,#34302d 25%,transparent 25%),linear-gradient(-45deg,#34302d 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#34302d 75%),linear-gradient(-45deg,transparent 75%,#34302d 75%)',
        backgroundSize: '24px 24px',
        backgroundPosition: '0 0,0 12px,12px -12px,-12px 0',
      }}
    >
      <style>{LOWER_THIRD_CSS}</style>
      <div
        className="lt-stage"
        style={{
          width: LOWER_THIRD_WIDTH,
          height: LOWER_THIRD_HEIGHT,
          transform: `scale(${scale})`,
          position: 'absolute',
          left: 0,
          bottom: 0,
          transformOrigin: 'bottom left',
          pointerEvents: 'none',
        }}
      >
        <BandLayers html={html} replay={replay} />
      </div>
    </div>
  );
}

interface PreviewLayer {
  id: number;
  html: string;
  state: 'waiting' | 'on' | 'swap' | 'out' | 'swapout';
}

const keyOf = (html: string) => /data-k="([^"]+)"/.exec(html)?.[1] ?? null;

/**
 * The band's layers, run the way the OBS page runs them: a new frame waits a
 * moment and plays its design's entrance, the old one plays its exit and is
 * removed, and a frame with the same design only changes its words. So the
 * preview shows the animations the stream gets, exits included.
 */
function BandLayers({ html, replay }: { html: string; replay: number }) {
  const [layers, setLayers] = useState<PreviewLayer[]>([]);
  const next = useRef(1);
  const lastReplay = useRef(replay);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    const later = (ms: number, fn: () => void) => {
      const id = setTimeout(() => {
        timers.current.delete(id);
        fn();
      }, ms);
      timers.current.add(id);
    };
    const replayed = lastReplay.current !== replay;
    lastReplay.current = replay;
    const id = next.current++;
    setLayers((prev) => {
      const live = prev.filter((l) => l.state === 'on' || l.state === 'swap' || l.state === 'waiting');
      const cur = live[live.length - 1];
      const swap = !!(html && cur && !replayed && keyOf(html) && keyOf(html) === keyOf(cur.html));
      const gone = new Set(live.map((l) => l.id));
      const out: PreviewLayer[] = prev.map((l) =>
        gone.has(l.id) ? { ...l, state: swap ? 'swapout' : 'out' } : l,
      );
      later(swap ? 400 : LOWER_THIRD_EXIT_MS, () => setLayers((now) => now.filter((l) => !gone.has(l.id))));
      if (!html) return out;
      if (swap) return [...out, { id, html, state: 'swap' }];
      later(30, () => setLayers((now) => now.map((l) => (l.id === id ? { ...l, state: 'on' } : l))));
      return [...out, { id, html, state: 'waiting' }];
    });
  }, [html, replay]);

  return (
    <>
      {layers.map((layer) => (
        <div
          key={layer.id}
          className={clsx(
            'lt-layer',
            (layer.state === 'on' || layer.state === 'swap' || layer.state === 'swapout') && 'lt-on',
            layer.state === 'swap' && 'lt-swap',
            layer.state === 'swapout' && 'lt-swapout',
            layer.state === 'out' && 'lt-out',
          )}
          dangerouslySetInnerHTML={{ __html: layer.html }}
        />
      ))}
    </>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Check, Copy, Play, Plus, Trash2, X } from 'lucide-react';
import type { StreamInfo } from '../../../shared/ipc';
import type { StreamSettings } from '../../../shared/types';
import {
  LOWER_THIRD_CSS,
  LOWER_THIRD_HEIGHT,
  LOWER_THIRD_WIDTH,
  lowerThirdMarkup,
  type LowerThirdFrame,
} from '../../../shared/lowerThird';
import { DEFAULT_SETTINGS } from '../../../shared/schema';
import { useOutput } from '../../state/outputStore';
import { useSettings } from '../../state/settingsStore';
import { streamFrame, useStreamCard, useStreamFrame } from '../../state/streamOverlay';
import { uid } from '../../lib/util';
import { Button, Chip, IconButton, Input, Toggle } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Lower thirds for the livestream.
 *
 * The stream sees the camera, not the projector, so it gets a band instead of
 * a full screen: a name card the operator puts up, or — while "follow" is on —
 * the hymn and the passage the room is reading. OBS loads the band as a
 * Browser source from this computer; this page is where it is set up and run.
 */
export function StreamControl() {
  const stream = useSettings((s) => s.settings.stream ?? DEFAULT_SETTINGS.stream!);
  const update = useSettings((s) => s.update);
  const setStream = (patch: Partial<StreamSettings>) => update({ stream: { ...stream, ...patch } });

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
  const draft = !card && typed ? streamFrame(live, { title: name, subtitle: role }, false) : null;

  const save = () => {
    if (!typed) return;
    const exists = stream.names.some((n) => n.name === name.trim() && n.role === role.trim());
    if (exists) return;
    setStream({ names: [...stream.names, { id: uid('n'), name: name.trim(), role: role.trim() }] });
  };

  return (
    <div className="flex min-h-0 flex-1 gap-4 overflow-y-auto p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex h-5 items-center gap-2">
          <h2 className="label">{t('messages.preview')}</h2>
          {draft ? (
            <Chip tone="stage">{t('stream.draft')}</Chip>
          ) : onStream.kind !== 'none' ? (
            <Chip tone="live">{t('stream.onAir')}</Chip>
          ) : null}
        </header>
        <LowerThirdPreview frame={draft ?? onStream} />
        {!draft && onStream.kind === 'none' && <p className="text-small text-bone-faint">{t('stream.empty')}</p>}
        <p className="text-small text-bone-faint">{t('stream.intro')}</p>
      </div>

      <div className="flex w-[calc(340px*var(--ui-scale))] shrink-0 flex-col gap-3">
        <OutputBox enabled={stream.enabled} onEnabled={(enabled) => setStream({ enabled })} />

        <section
          className={clsx(
            'flex flex-col gap-2.5 rounded-panel border p-2.5 transition-colors duration-150',
            card ? 'border-onair-edge bg-onair-soft' : 'border-ink-600 bg-ink-800',
          )}
        >
          <header className="flex h-5 items-center gap-2">
            <h2 className="label truncate">{t('stream.card')}</h2>
            {card && (
              <span className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap text-micro font-bold uppercase tracking-[0.06em] text-onair">
                <span className="lamp h-1.5 w-1.5 rounded-full bg-onair" />
                {t('stream.onAir')}
              </span>
            )}
          </header>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('stream.namePlaceholder')}
            aria-label={t('stream.name')}
            title={t('stream.name')}
            maxLength={80}
            className="font-semibold"
          />
          <Input
            value={role}
            onChange={(event) => setRole(event.target.value)}
            placeholder={t('stream.rolePlaceholder')}
            aria-label={t('stream.role')}
            title={t('stream.role')}
            maxLength={120}
          />
          {card ? (
            <div className="flex flex-col gap-1.5">
              {changed && (
                <Button
                  tone="live"
                  block
                  icon={<Check size={12} />}
                  disabled={!typed}
                  onClick={() => showCard({ title: name.trim(), subtitle: role.trim() })}
                >
                  {t('stream.update')}
                </Button>
              )}
              <Button tone="outline" block icon={<X size={12} />} onClick={hideCard}>
                {t('stream.hide')}
              </Button>
            </div>
          ) : (
            <div className="flex gap-1.5">
              <Button
                tone="live"
                className="flex-1"
                icon={<Play size={11} />}
                disabled={!typed}
                onClick={() => showCard({ title: name.trim(), subtitle: role.trim() })}
              >
                {t('stream.show')}
              </Button>
              <Button tone="outline" icon={<Plus size={12} />} disabled={!typed} onClick={save}>
                {t('stream.save')}
              </Button>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-1">
          <h2 className="label px-0.5">{t('stream.saved')}</h2>
          {stream.names.length === 0 ? (
            <p className="px-0.5 text-small leading-snug text-bone-faint">{t('stream.savedEmpty')}</p>
          ) : (
            <ul className="flex flex-col">
              {stream.names.map((entry) => {
                const up = card?.title === entry.name && card?.subtitle === entry.role;
                const picked = name.trim() === entry.name && role.trim() === entry.role;
                return (
                  <li key={entry.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => {
                        setName(entry.name);
                        setRole(entry.role);
                      }}
                      className={clsx(
                        'flex h-row w-full items-center gap-2 rounded-control px-2 pr-8 text-left transition-colors',
                        picked ? 'bg-signal-soft' : 'hover:bg-ink-700',
                      )}
                    >
                      {up && <span className="lamp h-1.5 w-1.5 shrink-0 rounded-full bg-onair" />}
                      <span className={clsx('truncate text-base', picked ? 'text-signal' : 'text-bone')}>{entry.name}</span>
                      {entry.role && <span className="truncate text-small text-bone-faint">{entry.role}</span>}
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
        </section>

        <div className="rounded-panel border border-ink-600 bg-ink-800 px-2.5 py-1.5">
          <Toggle
            checked={stream.follow}
            onChange={(follow) => setStream({ follow })}
            label={t('stream.follow')}
            hint={t('stream.followHint')}
          />
        </div>
      </div>
    </div>
  );
}

/** Turning the OBS page on, and the address to give OBS. */
function OutputBox({ enabled, onEnabled }: { enabled: boolean; onEnabled(enabled: boolean): void }) {
  const [info, setInfo] = useState<StreamInfo | null>(null);
  const [copied, setCopied] = useState(false);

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
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  const toggle = async (next: boolean) => {
    onEnabled(next);
    setInfo(await window.vea.setStreamEnabled(next));
  };

  const url = info?.url ?? '';
  const connected = (info?.viewers ?? 0) > 0;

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
      <Toggle checked={enabled} onChange={(next) => void toggle(next)} label={t('stream.enable')} />
      {info?.enabled && url && (
        <>
          <div className="flex items-center gap-2">
            <code className="selectable num min-w-0 flex-1 truncate rounded-control border border-ink-600 bg-ink-850 px-2 py-1.5 text-small text-bone">
              {url}
            </code>
            <Button
              tone="outline"
              icon={copied ? <Check size={12} /> : <Copy size={12} />}
              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
            >
              {copied ? t('stream.copied') : t('stream.copy')}
            </Button>
          </div>
          <p className="text-small leading-snug text-bone-faint">{t('stream.outputHint')}</p>
        </>
      )}
      {enabled && info && !info.enabled && (
        <p className="text-small leading-snug text-onair">
          {t('stream.failed')}
          {info.error ? `: ${info.error}` : ''}
        </p>
      )}
    </section>
  );
}

/**
 * The band as OBS paints it, over a checkerboard that stands for the camera:
 * the same markup and CSS as the page OBS loads, scaled down.
 */
function LowerThirdPreview({ frame }: { frame: LowerThirdFrame }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / LOWER_THIRD_WIDTH));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const html = lowerThirdMarkup(frame);

  return (
    <div
      ref={ref}
      className="relative w-full shrink-0 overflow-hidden shadow-[inset_0_0_0_1px_var(--ink-600)]"
      style={{
        aspectRatio: '16 / 9',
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
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        {html && <div className="lt-layer lt-on" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  );
}

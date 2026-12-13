import { useEffect, useMemo, useState } from 'react';
import { clsx } from 'clsx';
import { Check, ListPlus, MonitorUp, Play, Plus, Usb } from 'lucide-react';
import type { UsbDrive, UsbFile } from '../../../shared/ipc';
import { kindOf } from '../../lib/assetUrl';
import { fileSize } from '../../lib/util';
import { t } from '../../lib/i18n';
import { sendCue, stageCue } from '../../state/actions';
import { addUsbToLibrary, addUsbToService, driveName, withUsbCue } from '../../state/usb';
import { Button, Empty, IconButton } from '../../ui';
import { KindIcon, Thumbnail } from './AssetBrowser';

/**
 * Everything on a USB stick that Vea can show, in one grid.
 *
 * A stick arrives with its files buried in "Iglesia/2026/Diciembre", next to
 * someone's tax forms. So the folders are flattened: only pictures, video,
 * sound, PDFs and presentations are listed, newest first, with the folder
 * each came from under its name. Tiles are picked with a click and added
 * together; each is copied into Vea on the way in.
 */
export function UsbFiles({ drive }: { drive: UsbDrive }) {
  const [files, setFiles] = useState<UsbFile[] | null>(null);
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setFiles(null);
    setPicked(new Set());
    void window.vea.usbFiles(drive.path).then((result) => {
      if (!alive) return;
      setFiles(result.files);
      setMore(result.more);
    });
    return () => {
      alive = false;
    };
  }, [drive.path]);

  const chosen = useMemo(() => (files ?? []).filter((file) => picked.has(file.path)).map((f) => f.path), [files, picked]);
  const toggle = (path: string) =>
    setPicked((before) => {
      const next = new Set(before);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      setPicked(new Set());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-usb-files>
      <div className="rule-b flex min-h-[calc(44px*var(--ui-scale))] shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5">
        <Usb size={14} className="shrink-0 text-signal" />
        <h3 className="truncate text-mid font-semibold text-bone">{driveName(drive)}</h3>
        <span className="text-small text-bone-dim">
          {files === null
            ? t('usb.reading')
            : picked.size > 0
              ? t('usb.picked').replace('{n}', String(picked.size))
              : t('usb.count').replace('{n}', String(files.length))}
        </span>
        <span className="flex-1" />
        {files && files.length > 0 && (
          <Button
            tone="quiet"
            size="sm"
            onClick={() => setPicked(picked.size === files.length ? new Set() : new Set(files.map((f) => f.path)))}
          >
            {picked.size === files.length ? t('usb.pickNone') : t('usb.pickAll')}
          </Button>
        )}
      </div>

      {files === null ? null : files.length === 0 ? (
        <Empty icon={<Usb size={22} />}>{t('usb.empty')}</Empty>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(calc(190px*var(--ui-scale)),1fr))] gap-3">
            {files.map((file) => {
              const on = picked.has(file.path);
              const kind = kindOf(file.path);
              return (
                <figure
                  key={file.path}
                  data-usb-file={file.name}
                  className={clsx(
                    'group cursor-pointer overflow-hidden rounded-panel border bg-ink-850 transition-colors',
                    on ? 'border-signal shadow-[0_0_0_1px_var(--signal)]' : 'border-ink-600 hover:border-ink-500',
                  )}
                  onClick={() => toggle(file.path)}
                >
                  <div className="relative aspect-video bg-black">
                    <Thumbnail path={file.path} kind={kind} />
                    <span
                      className={clsx(
                        'absolute right-1.5 top-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-control border-[1.5px]',
                        on ? 'border-signal bg-signal text-ink-900' : 'border-white/80 bg-black/40 text-transparent',
                      )}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <div className="absolute inset-x-0 bottom-0 flex items-center gap-0.5 bg-gradient-to-t from-black/90 to-transparent px-1 pb-1 pt-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton
                        label={t('common.stage')}
                        size="sm"
                        tone="overlay"
                        onClick={(event) => {
                          event.stopPropagation();
                          void withUsbCue(file.path, (cue) => stageCue(cue));
                        }}
                      >
                        <MonitorUp size={12} />
                      </IconButton>
                      <IconButton
                        label={t('common.send')}
                        size="sm"
                        tone="overlay"
                        onClick={(event) => {
                          event.stopPropagation();
                          void withUsbCue(file.path, (cue) => sendCue(cue));
                        }}
                      >
                        <Play size={12} />
                      </IconButton>
                    </div>
                  </div>
                  <figcaption className="px-2.5 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <KindIcon kind={kind} />
                      <span className="min-w-0 flex-1 truncate text-base text-bone-soft" title={file.name}>
                        {file.name}
                      </span>
                      <span className="num shrink-0 whitespace-nowrap text-micro text-bone-faint">{fileSize(file.sizeBytes)}</span>
                    </div>
                    {file.folder && (
                      <p className="truncate pl-[17px] text-micro text-bone-faint" title={file.folder}>
                        {file.folder}
                      </p>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </div>
          {more && <p className="mt-3 text-small text-bone-dim">{t('usb.more')}</p>}
        </div>
      )}

      {/* What to do with the picked files, once there are some. */}
      {picked.size > 0 && (
        <div className="rise rule-t flex shrink-0 flex-wrap items-center gap-2 bg-ink-800 px-3 py-2" data-usb-actions>
          <span className="text-base font-medium text-signal">{t('usb.picked').replace('{n}', String(picked.size))}</span>
          <span className="flex-1" />
          <Button
            tone="outline"
            disabled={busy}
            icon={<Plus size={13} />}
            onClick={() => void run(() => addUsbToLibrary(chosen))}
            data-usb-add-library
          >
            {t('usb.addLibrary')}
          </Button>
          <Button
            tone="solid"
            disabled={busy}
            icon={<ListPlus size={13} />}
            onClick={() => void run(() => addUsbToService(chosen))}
            data-usb-add-service
          >
            {t('usb.addService')}
          </Button>
        </div>
      )}
    </div>
  );
}

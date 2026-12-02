/**
 * Files members send from home, the control window half.
 *
 * Main fetches them from the church's mailbox (src/main/inbox.ts). Here they
 * join the library as received files for their service's date, and the
 * operator hears who sent what for which day. The program planned for that
 * date then offers them (`ReceivedForDay` in the rundown).
 */

import { useEffect } from 'react';
import { create } from 'zustand';
import type { InboxFile, InboxInfo } from '../../shared/ipc';
import type { Asset } from '../../shared/types';
import { useLibrary } from './libraryStore';
import { toast, useUi } from './uiStore';
import { ensureDeck } from './decks';
import { isDeckFile } from '../domain/slides';
import { getLanguage, t } from '../lib/i18n';

interface InboxState {
  info: InboxInfo | null;
  connect(key: string): Promise<InboxInfo | null>;
  disconnect(): Promise<void>;
  check(): Promise<void>;
}

export const useInbox = create<InboxState>((set) => ({
  info: null,
  async connect(key) {
    if (!window.vea?.inboxConnect) return null;
    const info = await window.vea.inboxConnect(key);
    set({ info });
    return info;
  },
  async disconnect() {
    set({ info: await window.vea.inboxDisconnect() });
  },
  async check() {
    set({ info: await window.vea.inboxCheck() });
  },
}));

/** "sáb 6 dic": the way a service's date is said everywhere in this feature. */
export function dayLabel(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date
    .toLocaleDateString(getLanguage() === 'en' ? 'en' : 'es', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')
    .replace(',', '');
}

/** Received files sent for this date that are not in the program yet. */
export function receivedFor(date: string | undefined, assets: Asset[], refs: Set<string>): Asset[] {
  if (!date) return [];
  return assets.filter((asset) => asset.forDate === date && !refs.has(asset.path));
}

function take(files: InboxFile[]): void {
  if (files.length === 0) return;
  const library = useLibrary.getState();
  const added = library.addAssets(
    files.map((file) => ({
      path: file.path,
      name: file.name,
      receivedFrom: file.from,
      forDate: file.forDate || undefined,
      receivedNote: file.note || undefined,
    })),
  );
  void window.vea.inboxAck(files.map((file) => file.id));
  for (const asset of added) {
    // A presentation is turned into pictures now, so it is ready on the day.
    if (isDeckFile(asset.path)) void ensureDeck(asset.path);
  }
  if (added.length === 0) return;

  const first = files[0];
  const when = first.forDate ? ` · ${dayLabel(first.forDate)}` : '';
  const text =
    added.length === 1
      ? `${first.from} ${t('assets.received')} ${first.name}${when}`
      : `${added.length} ${t('inbox.filesArrived')}`;
  const service = first.forDate ? library.services.find((s) => s.date === first.forDate && !s.archived) : undefined;
  toast(text, {
    action: {
      label: t('assets.show'),
      run: () => {
        if (service) {
          useLibrary.getState().setActiveService(service.id);
          return;
        }
        const ui = useUi.getState();
        ui.setTab('assets');
        ui.setPanel('assets', { mode: 'library', filter: 'received', query: '' });
      },
    },
  });
}

/** Mounted once, at the App root. */
export function useInboxLink(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.inboxInfo) return;
    void api.inboxInfo().then((info) => useInbox.setState({ info }));
    void api.inboxPending().then(take);
    const stopInfo = api.onInboxInfo((info) => useInbox.setState({ info }));
    const stopFiles = api.onInboxFiles(take);
    return () => {
      stopInfo();
      stopFiles();
    };
  }, []);
}

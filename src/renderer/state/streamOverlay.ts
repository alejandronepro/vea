/**
 * What the livestream's lower third says.
 *
 * Two sources, one band. A name card the operator puts up (the preacher, the
 * special music) wins while it is up. Otherwise, with "follow" on, the band
 * carries what the projector shows: a hymn's title, then its stanzas, and
 * Bible passages with their reference. Black on the projector empties the
 * band too, because the room and the stream are watching the same moment.
 */

import { useEffect } from 'react';
import { create } from 'zustand';
import { NO_LOWER_THIRD, type LowerThirdFrame } from '../../shared/lowerThird';
import type { OutputState, StreamSettings } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/schema';
import { useOutput } from './outputStore';
import { useSettings } from './settingsStore';
import { t } from '../lib/i18n';

export interface NameCard {
  title: string;
  subtitle: string;
}

interface StreamCardStore {
  /** The name card on the stream, if any. Never saved: each service starts clear. */
  card: NameCard | null;
  showCard(card: NameCard): void;
  hideCard(): void;
}

export const useStreamCard = create<StreamCardStore>((set) => ({
  card: null,
  showCard: (card) => set({ card }),
  hideCard: () => set({ card: null }),
}));

export function streamSettings(): StreamSettings {
  return useSettings.getState().settings.stream ?? DEFAULT_SETTINGS.stream!;
}

/** The band's look, as the operator chose it in Transmisión. */
export type BandLook = Pick<StreamSettings, 'style' | 'opacity' | 'motion'>;

export function bandLook(stream: StreamSettings | undefined): BandLook {
  return { style: stream?.style, opacity: stream?.opacity, motion: stream?.motion };
}

/** What the projector would put in the band, ignoring any name card. */
export function followFrame(live: OutputState, look: BandLook = {}): LowerThirdFrame {
  if (live.black) return NO_LOWER_THIRD;
  const accent = live.theme.accentColor;
  const style = look;
  const slide = live.slide;
  if (slide.kind === 'hymn') {
    const d = slide.data;
    if (d.variant === 'title') {
      return { kind: 'card', title: d.title, subtitle: `${t('stream.hymn')} ${d.number}`, accent, ...style };
    }
    const lines = d.content
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) return NO_LOWER_THIRD;
    return { kind: 'lyrics', lines, caption: `${d.number} · ${d.title}`, accent, ...style };
  }
  if (slide.kind === 'bible') {
    const text = slide.data.columns[0]?.text.trim();
    if (!text) return NO_LOWER_THIRD;
    return { kind: 'verse', text, reference: slide.data.reference, accent, ...style };
  }
  return NO_LOWER_THIRD;
}

export function streamFrame(
  live: OutputState,
  card: NameCard | null,
  follow: boolean,
  look: BandLook = {},
): LowerThirdFrame {
  if (card && (card.title.trim() || card.subtitle.trim())) {
    return {
      kind: 'card',
      title: card.title.trim(),
      subtitle: card.subtitle.trim(),
      accent: live.theme.accentColor,
      ...look,
    };
  }
  return follow ? followFrame(live, look) : NO_LOWER_THIRD;
}

/** The band as it is on the stream right now. */
export function useStreamFrame(): LowerThirdFrame {
  const live = useOutput((s) => s.live);
  const card = useStreamCard((s) => s.card);
  const follow = useSettings((s) => s.settings.stream?.follow ?? true);
  const style = useSettings((s) => s.settings.stream?.style);
  const opacity = useSettings((s) => s.settings.stream?.opacity);
  const motion = useSettings((s) => s.settings.stream?.motion);
  return streamFrame(live, card, follow, { style, opacity, motion });
}

/** Mounted once, at the App root: keeps the OBS page in step. */
export function useStreamOverlay(): void {
  useEffect(() => {
    const api = window.vea;
    if (!api?.sendStreamFrame) return;
    let last = '';
    const report = () => {
      const frame = streamFrame(
        useOutput.getState().live,
        useStreamCard.getState().card,
        streamSettings().follow,
        bandLook(streamSettings()),
      );
      const key = JSON.stringify(frame);
      if (key === last) return;
      last = key;
      api.sendStreamFrame(frame);
    };
    report();
    const stops = [useOutput.subscribe(report), useStreamCard.subscribe(report), useSettings.subscribe(report)];
    return () => stops.forEach((stop) => stop());
  }, []);
}

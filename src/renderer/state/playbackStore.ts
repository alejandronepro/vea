/**
 * The playback engine.
 *
 * A deck is an ordered list of cues. A service is a deck; so is a single hymn
 * the operator picked from the browser. Because there is only one engine, the
 * transport bar, the preview monitor and the keyboard all mean the same thing
 * whether or not a service is running.
 */

import { create } from 'zustand';
import type { Cue, DeckMediaControl, SlidePayload } from '../../shared/types';
import { resolveCue, cueTitle, type ResolvedCue } from '../domain/deck';
import { slideAtTime, timeOfSlide } from '../domain/hymnal';
import { clamp } from '../lib/util';
import { currentSettings } from './settingsStore';
import { useOutput } from './outputStore';
import { clearSession, recordSession } from './session';
import { ensureDeck } from './decks';
import { useSlideMedia } from './slideMedia';
import {
  audioSnapshot,
  pauseTrack,
  playHymn,
  resumeTrack,
  seekTrack,
  stopTrack,
  subscribeAudio,
  type AudioSnapshot,
} from './hymnAudio';

export type DeckSource = { kind: 'service'; serviceId: string } | { kind: 'quick' };

interface PlaybackState {
  deck: Cue[];
  source: DeckSource;
  cueIndex: number;
  slideIndex: number;
  /** The cue currently on screen, with its slides resolved. */
  current: ResolvedCue | null;
  /** The slide the operator would reach by pressing Next. */
  upNext: { slide: SlidePayload; label: string } | null;
  /** True while a deck is being run, as opposed to a one-off send. */
  live: boolean;
  /** Epoch ms the service started, for the elapsed clock. */
  startedAt: number | null;
  audio: AudioSnapshot;

  /** Replace the deck and go to `startIndex`, at `startSlide` of it. */
  start(deck: Cue[], source: DeckSource, startIndex?: number, startSlide?: number): Promise<void>;
  /** Send one cue without entering a deck — a pick from the library. */
  quickSend(cue: Cue, slideIndex?: number): Promise<void>;
  /** Resolve a cue for staging, without touching the screen. */
  prepare(cue: Cue, slideIndex?: number): Promise<{ slide: SlidePayload; label: string } | null>;

  go(cueIndex: number, slideIndex?: number): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  nextCue(): Promise<void>;
  previousCue(): Promise<void>;
  goToSlide(slideIndex: number): Promise<void>;
  stop(): void;

  /** Play, pause, restart or seek the videos on the live PowerPoint slide. */
  slideMedia(command: DeckMediaControl['command'], at?: number): void;
  /** Pause a slide's video that is playing, or play it. */
  toggleSlideMedia(): void;

  toggleTrack(): void;
  seekTrackMs(ms: number): void;

  /** Keep a running deck in step with an edited service. */
  syncDeck(deck: Cue[], serviceId: string): void;
}

/**
 * Guards against an out-of-order resolve landing after a newer one. Every
 * navigation takes a ticket; a resolve whose ticket is stale is dropped.
 */
let ticket = 0;

/** Timer that follows the backing track and advances slides with it. */
let follower: ReturnType<typeof setInterval> | null = null;

function stopFollowing(): void {
  if (follower !== null) {
    clearInterval(follower);
    follower = null;
  }
}

function slideLabel(resolved: ResolvedCue, slideIndex: number): string {
  const slide = resolved.slides[slideIndex];
  const title = cueTitle(resolved.cue);
  if (!slide) return title;

  if (slide.kind === 'hymn') {
    // The stanza is the count people use; a slide count ("2/5", title
    // included) beside it was a second numbering for the same moment.
    const { variant, marker } = slide.data;
    const part = variant === 'title' ? '' : variant === 'chorus' ? 'Coro' : `Estrofa ${marker}`;
    return part ? `${title} — ${part}` : title;
  }
  if (slide.kind === 'deck' || slide.kind === 'custom') {
    return slide.data.total > 1 ? `${title} (${slide.data.index + 1}/${slide.data.total})` : title;
  }
  if (slide.kind === 'bible') {
    return slide.data.total > 1
      ? `${slide.data.reference} (${slide.data.index + 1}/${slide.data.total})`
      : slide.data.reference;
  }
  return title;
}

/** Read fresh each tick, so changing the setting mid-hymn takes effect at once. */
function leadMs(): number {
  return currentSettings().hymnLeadMs ?? 0;
}

async function resolve(cue: Cue): Promise<ResolvedCue> {
  const settings = currentSettings();
  // A deck that has never been rendered, or whose file changed, renders here
  // with a progress toast rather than leaving the operator staring at nothing.
  if (cue.kind === 'slides') await ensureDeck(cue.ref);
  return resolveCue(cue, settings.language, settings.bibleVersions);
}

export const usePlayback = create<PlaybackState>((set, get) => {
  /** Send the slide at `slideIndex` of `resolved` to the screen. */
  function paint(resolved: ResolvedCue, slideIndex: number): void {
    const slide = resolved.slides[slideIndex];
    if (!slide) return;
    const label = slideLabel(resolved, slideIndex);
    useOutput.getState().send(slide, label);
    remember(resolved, slideIndex, label);
  }

  /**
   * Note where the screen is, slide by slide, so a restart mid-service can
   * come back to the same stanza rather than the top of the hymn. A program
   * is remembered by its place in the deck; a single pick from the library,
   * which has no program to find it in, by the item itself.
   */
  function remember(resolved: ResolvedCue, slideIndex: number, label: string): void {
    const { live, source, cueIndex } = get();
    const savedAt = Date.now();
    if (live && source.kind === 'service') {
      recordSession({ serviceId: source.serviceId, cueIndex, slideIndex, savedAt, label });
    } else if (!live) {
      recordSession({ serviceId: null, cueIndex: 0, slideIndex, savedAt, label, cue: resolved.cue });
    }
  }

  /** Work out what Next would show, for the preview monitor. */
  async function computeUpNext(): Promise<void> {
    const { deck, cueIndex, slideIndex, current, live } = get();
    if (!live || !current) {
      set({ upNext: null });
      return;
    }

    if (slideIndex + 1 < current.slides.length) {
      set({
        upNext: {
          slide: current.slides[slideIndex + 1],
          label: slideLabel(current, slideIndex + 1),
        },
      });
      return;
    }

    const nextIndex = nextPlayableIndex(deck, cueIndex);
    if (nextIndex === -1) {
      set({ upNext: null });
      return;
    }

    const mine = ticket;
    const resolved = await resolve(deck[nextIndex]);
    if (mine !== ticket) return;
    set({ upNext: { slide: resolved.slides[0], label: slideLabel(resolved, 0) } });
  }

  /**
   * Fade the screen out, then empty it.
   *
   * Used when a hymn's recording reaches its end with nothing queued behind
   * it: the last stanza would otherwise sit there through the silence. The
   * fade is the same Black the operator has under their thumb, held long
   * enough to read as a dissolve, and it aborts the moment anything else
   * reaches the screen — an operator who sends the next thing mid-fade wins.
   */
  function fadeOutAndClear(): void {
    const output = useOutput.getState();
    if (output.live.slide.kind === 'blank' || output.live.black) return;

    output.setBlack(true);
    const fading = useOutput.getState().live.revision;

    setTimeout(() => {
      if (useOutput.getState().live.revision !== fading) return;
      get().stop();
      useOutput.getState().setBlack(false);
    }, 520);
  }

  /**
   * Start the backing track and follow it, when the cue asks for that. The
   * recording starts where `slideIndex` is sung, so a hymn sent from the
   * middle stays there instead of the follower dragging it back to the title.
   */
  function beginTrack(resolved: ResolvedCue, slideIndex = 0): void {
    stopFollowing();
    const hymn = resolved.hymn;
    if (!hymn) {
      stopTrack();
      return;
    }

    const settings = currentSettings();
    const track = resolved.cue.options?.track ?? settings.hymnTrack;

    // Lyrics only: nothing plays and nothing advances itself. This is the mode
    // for a live pianist, where the congregation sets the pace and the operator
    // follows them rather than a recording.
    if (track === 'none') {
      stopTrack();
      return;
    }

    const autoplay = resolved.cue.options?.autoplay ?? settings.hymnAutoplay;
    if (!autoplay) {
      stopTrack();
      return;
    }
    void playHymn(hymn.number, track, {
      startMs: timeOfSlide(hymn, slideIndex, leadMs()),
      onEnded: () => {
        // A hymn that plays to its end hands over to the next cue on its own,
        // which is what an operator expects when the music decides the timing.
        if (get().live) {
          void get().nextCue();
          return;
        }
        // A hymn picked from the library has nothing to hand over to, so the
        // screen fades itself out rather than holding the last stanza through
        // the silence that follows the music.
        if (currentSettings().clearAfterHymn) fadeOutAndClear();
      },
    });

    if (!hymn.timing?.length) return;

    // An interval, not requestAnimationFrame: the operator will alt-tab to
    // their notes mid-hymn, and rAF stops in a hidden window.
    follower = setInterval(() => {
      const snapshot = audioSnapshot();
      if (!snapshot.playing) return;
      const state = get();
      if (!state.current?.hymn || state.current.hymn.number !== hymn.number) return;

      const target = slideAtTime(hymn, snapshot.position, state.current.slides.length, leadMs());
      if (target !== state.slideIndex) {
        set({ slideIndex: target });
        paint(state.current, target);
        void computeUpNext();
      }
    }, 60);
  }

  const unsubscribeAudio = subscribeAudio((audio) => set({ audio }));
  void unsubscribeAudio; // the engine lives as long as the window

  return {
    deck: [],
    source: { kind: 'quick' },
    cueIndex: -1,
    slideIndex: 0,
    current: null,
    upNext: null,
    live: false,
    startedAt: null,
    audio: audioSnapshot(),

    async start(deck, source, startIndex = 0, startSlide = 0) {
      const playable = deck.filter((cue) => !cue.skipped);
      if (playable.length === 0) return;

      stopFollowing();
      stopTrack(false);
      useOutput.getState().discard();
      // A hold left on from setting up would swallow the opening slide and look
      // exactly like the app failing to start, so going live lifts it.
      if (useOutput.getState().live.freeze) useOutput.getState().setFreeze(false);

      set({
        deck,
        source,
        live: true,
        startedAt: Date.now(),
        cueIndex: -1,
        slideIndex: 0,
        current: null,
      });

      const index = firstPlayableFrom(deck, startIndex);
      if (index === -1) return;
      await get().go(index, index === startIndex ? startSlide : 0);
    },

    async quickSend(cue, slideIndex = 0) {
      stopFollowing();
      stopTrack();

      const mine = ++ticket;
      const resolved = await resolve(cue);
      if (mine !== ticket) return;

      const index = clamp(slideIndex, 0, resolved.slides.length - 1);
      set({
        deck: [cue],
        source: { kind: 'quick' },
        live: false,
        startedAt: null,
        cueIndex: 0,
        slideIndex: index,
        current: resolved,
        upNext: null,
      });
      paint(resolved, index);
      beginTrack(resolved, index);
    },

    async prepare(cue, slideIndex = 0) {
      const resolved = await resolve(cue);
      const index = clamp(slideIndex, 0, resolved.slides.length - 1);
      const slide = resolved.slides[index];
      if (!slide) return null;
      return { slide, label: slideLabel(resolved, index) };
    },

    async go(cueIndex, slideIndex = 0) {
      const { deck } = get();
      const cue = deck[cueIndex];
      if (!cue) return;

      const mine = ++ticket;
      const leavingCue = get().cueIndex !== cueIndex;
      if (leavingCue) {
        stopFollowing();
        stopTrack();
      }

      const resolved = await resolve(cue);
      if (mine !== ticket) return;

      const index = clamp(slideIndex, 0, resolved.slides.length - 1);
      set({ cueIndex, slideIndex: index, current: resolved });
      paint(resolved, index);
      if (leavingCue) beginTrack(resolved, index);
      else if (resolved.hymn && audioSnapshot().hasTrack) {
        // Staying on the same hymn: move the recording with the slide, or the
        // follower drags the slide back to wherever the music is.
        seekTrack(timeOfSlide(resolved.hymn, index, leadMs()));
      }
      void computeUpNext();
    },

    async next() {
      const { current, slideIndex } = get();
      if (!current) return;

      // A video set to start on a click starts on the first press, the way
      // the clicker starts it in PowerPoint; the next press moves on.
      const showing = current.slides[slideIndex];
      if (
        showing?.kind === 'deck' &&
        useOutput.getState().live.slide === showing &&
        showing.data.media?.some((m) => !m.autoplay) &&
        !showing.data.mediaControl
      ) {
        get().slideMedia('play');
        return;
      }

      if (slideIndex + 1 < current.slides.length) {
        const index = slideIndex + 1;
        set({ slideIndex: index });
        paint(current, index);
        // Skipping ahead by hand moves the music too, so the track and the
        // slides do not end up describing different verses.
        if (current.hymn && audioSnapshot().hasTrack) {
          seekTrack(timeOfSlide(current.hymn, index, leadMs()));
        }
        void computeUpNext();
        return;
      }
      await get().nextCue();
    },

    slideMedia(command, at) {
      const { current, slideIndex } = get();
      const live = useOutput.getState().live.slide;
      if (live.kind !== 'deck' || !live.data.media?.length) return;
      const slide: SlidePayload = {
        kind: 'deck',
        data: { ...live.data, mediaControl: { id: Date.now(), command, ...(at !== undefined ? { at } : {}) } },
      };
      // The resolved cue holds the same slide, so it is swapped there too:
      // the transport tells "on the deck" from "something else" by identity.
      if (current && current.slides[slideIndex] === live) {
        const slides = current.slides.slice();
        slides[slideIndex] = slide;
        set({ current: { ...current, slides } });
      }
      useOutput.getState().send(slide, useOutput.getState().liveLabel);
    },

    toggleSlideMedia() {
      const live = useOutput.getState().live.slide;
      if (live.kind !== 'deck') return;
      // Pause only what was asked to play and is playing. The sound's own
      // report trails a command by a moment, so it alone would read a quick
      // second press as the first one again.
      const control = live.data.mediaControl;
      const asked = control ? control.command !== 'pause' : !!live.data.media?.some((m) => m.autoplay);
      get().slideMedia(asked && useSlideMedia.getState().playing ? 'pause' : 'play');
    },

    async previous() {
      const { current, slideIndex } = get();
      if (!current) return;

      if (slideIndex > 0) {
        const index = slideIndex - 1;
        set({ slideIndex: index });
        paint(current, index);
        if (current.hymn && audioSnapshot().hasTrack) {
          seekTrack(timeOfSlide(current.hymn, index, leadMs()));
        }
        void computeUpNext();
        return;
      }
      await get().previousCue();
    },

    async nextCue() {
      const { deck, cueIndex, live } = get();
      const index = nextPlayableIndex(deck, cueIndex);
      if (index === -1) {
        if (live) get().stop();
        return;
      }
      await get().go(index, 0);
    },

    async previousCue() {
      const { deck, cueIndex } = get();
      const index = previousPlayableIndex(deck, cueIndex);
      if (index === -1) return;
      await get().go(index, 0);
    },

    async goToSlide(slideIndex) {
      const { current } = get();
      if (!current) return;
      const index = clamp(slideIndex, 0, current.slides.length - 1);
      set({ slideIndex: index });
      paint(current, index);
      if (current.hymn && audioSnapshot().hasTrack) {
        seekTrack(timeOfSlide(current.hymn, index, leadMs()));
      }
      void computeUpNext();
    },

    stop() {
      ticket++;
      stopFollowing();
      stopTrack();
      clearSession();
      set({
        deck: [],
        source: { kind: 'quick' },
        cueIndex: -1,
        slideIndex: 0,
        current: null,
        upNext: null,
        live: false,
        startedAt: null,
      });
      useOutput.getState().clear();
    },

    toggleTrack() {
      if (audioSnapshot().playing) pauseTrack();
      else resumeTrack();
    },

    seekTrackMs(ms) {
      seekTrack(ms);
      const { current } = get();
      if (!current?.hymn) return;
      // Dragging the scrubber should move the slide with it, not wait for the
      // follower's next tick.
      const target = slideAtTime(current.hymn, ms, current.slides.length, leadMs());
      if (target !== get().slideIndex) {
        set({ slideIndex: target });
        paint(current, target);
        void computeUpNext();
      }
    },

    syncDeck(deck, serviceId) {
      const { source, live } = get();
      if (!live || source.kind !== 'service' || source.serviceId !== serviceId) return;
      set({ deck });
      void computeUpNext();
    },
  };
});

// ── Deck navigation helpers ─────────────────────────────────────────────────

function firstPlayableFrom(deck: Cue[], from: number): number {
  for (let i = Math.max(0, from); i < deck.length; i++) if (!deck[i].skipped) return i;
  for (let i = 0; i < Math.max(0, from); i++) if (!deck[i].skipped) return i;
  return -1;
}

function nextPlayableIndex(deck: Cue[], from: number): number {
  for (let i = from + 1; i < deck.length; i++) if (!deck[i].skipped) return i;
  return -1;
}

function previousPlayableIndex(deck: Cue[], from: number): number {
  for (let i = from - 1; i >= 0; i--) if (!deck[i].skipped) return i;
  return -1;
}

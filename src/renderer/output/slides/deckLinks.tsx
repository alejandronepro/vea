import { createContext, useContext } from 'react';
import type { DeckLink, DeckLinkTarget } from '../../../shared/types';
import { t } from '../../lib/i18n';

/**
 * Buttons and links on a PowerPoint slide, laid over its picture.
 *
 * Only the views that can act on them provide a handler: the program monitor
 * and the presenter view draw a dashed outline so the operator can see what
 * is clickable; the projector follows a click but draws nothing, because the
 * room sees the slide. Thumbnails, Preview and "next" provide none, so a
 * click there never moves the screen.
 */
export interface DeckLinkHandler {
  /** Outline the areas. Off on the projector. */
  visible: boolean;
  follow(to: DeckLinkTarget): void;
}

export const DeckLinks = createContext<DeckLinkHandler | null>(null);

export function linkLabel(to: DeckLinkTarget): string {
  if (typeof to === 'number') return t('slides.linkTo').replace('{n}', String(to + 1));
  return t(
    to === 'next'
      ? 'slides.linkNext'
      : to === 'previous'
        ? 'slides.linkPrevious'
        : to === 'first'
          ? 'slides.linkFirst'
          : to === 'last'
            ? 'slides.linkLast'
            : 'slides.linkBack',
  );
}

export function DeckLinkLayer({ links }: { links: DeckLink[] | undefined }) {
  const handler = useContext(DeckLinks);
  if (!handler || !links?.length) return null;
  return (
    <>
      {links.map((link, index) => (
        <button
          key={index}
          type="button"
          data-deck-link={String(link.to)}
          title={handler.visible ? linkLabel(link.to) : undefined}
          aria-label={linkLabel(link.to)}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            handler.follow(link.to);
          }}
          className={handler.visible ? 'deck-link deck-link-shown' : 'deck-link'}
          style={{
            position: 'absolute',
            left: `${link.x * 100}%`,
            top: `${link.y * 100}%`,
            width: `${link.w * 100}%`,
            height: `${link.h * 100}%`,
            pointerEvents: 'auto',
          }}
        />
      ))}
    </>
  );
}

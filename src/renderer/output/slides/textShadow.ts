/**
 * The shadow behind projector text.
 *
 * Two layers: a tight one that draws a dark edge around every letter, so the
 * words stay readable over the bright part of a photo, and a wide soft one
 * that darkens the area behind the block without looking like a box.
 */
export const PROJECTOR_SHADOW = '0 1px 3px rgba(0,0,0,0.7), 0 3px 22px rgba(0,0,0,0.55)';

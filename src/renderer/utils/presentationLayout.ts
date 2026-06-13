/**
 * Unified presentation layout dimensions.
 * Both the output screen and preview use these exact dimensions for rendering.
 * The actual display is scaled from this base resolution.
 */

export const PRESENTATION_WIDTH = 1280;
export const PRESENTATION_HEIGHT = 720;
export const PRESENTATION_ASPECT_RATIO = '16 / 9';

/**
 * Get the presentation container styles.
 * Use in both output screen and preview to ensure identical rendering.
 */
export function getPresentationContainerStyle() {
  return {
    width: PRESENTATION_WIDTH,
    height: PRESENTATION_HEIGHT,
  };
}

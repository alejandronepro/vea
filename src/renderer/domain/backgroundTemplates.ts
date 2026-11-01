import type { MessageKey } from '../lib/i18n';

/**
 * The backgrounds that ship with Vea, in the order the Fondo panel shows them:
 * the church's own seasons first, then quiet ones for long readings.
 *
 * The pictures are `public/backgrounds/<id>.jpg`, painted by
 * `scripts/make-backgrounds.py`. Adding one here and there is all it takes.
 */
export interface BackgroundTemplate {
  id: string;
  name: MessageKey;
}

export const BACKGROUND_TEMPLATES: BackgroundTemplate[] = [
  { id: 'cruz-amanecer', name: 'bgTemplate.cruzAmanecer' },
  { id: 'calvario', name: 'bgTemplate.calvario' },
  { id: 'luz-celestial', name: 'bgTemplate.luzCelestial' },
  { id: 'santa-cena', name: 'bgTemplate.santaCena' },
  { id: 'aguas', name: 'bgTemplate.aguas' },
  { id: 'vitral', name: 'bgTemplate.vitral' },
  { id: 'montes', name: 'bgTemplate.montes' },
  { id: 'cielo-estrellado', name: 'bgTemplate.cieloEstrellado' },
  { id: 'amanecer', name: 'bgTemplate.amanecer' },
  { id: 'cielo-atardecer', name: 'bgTemplate.cieloAtardecer' },
  { id: 'destellos-dorados', name: 'bgTemplate.destellosDorados' },
  { id: 'verde-paz', name: 'bgTemplate.verdePaz' },
  { id: 'azul-sereno', name: 'bgTemplate.azulSereno' },
  { id: 'lino', name: 'bgTemplate.lino' },
];

/** The bundled picture, for a thumbnail. Not the copy the projector shows. */
export function templatePreviewUrl(id: string): string {
  return `${import.meta.env.BASE_URL}backgrounds/${id}.jpg`;
}

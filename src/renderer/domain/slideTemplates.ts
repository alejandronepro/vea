/**
 * Ready-made slide sets for the occasions a church marks: a baptism, the
 * Lord's Supper, a wedding, a child's dedication, a welcome.
 *
 * Each is a starting point the operator edits — names, dates, a photo — not a
 * fixed deck. The words are [Spanish, English] pairs, picked when the set is
 * made, and the verses are RVR1960 / KJV as Vea's own Bibles print them.
 */

import type { CustomBackground, CustomLayout, CustomSlide, SlideSet } from '../../shared/types';
import { uid } from '../lib/util';
import { pick } from './messageTemplates';

type Pair = readonly [string, string];

interface TemplateSlide {
  layout: CustomLayout;
  title: Pair;
  text: Pair;
}

export interface SlideTemplate {
  id: string;
  name: Pair;
  /** One of Vea's own backgrounds (`public/backgrounds/<id>.jpg`), or null. */
  background: string | null;
  slides: TemplateSlide[];
}

const S = (layout: CustomLayout, title: Pair, text: Pair = ['', '']): TemplateSlide => ({ layout, title, text });

export const SLIDE_TEMPLATES: SlideTemplate[] = [
  {
    id: 'baptism',
    name: ['Bautismo', 'Baptism'],
    background: 'aguas',
    slides: [
      S('title', ['Ceremonia de bautismo', 'Baptism service'], ['Nombre de quien se bautiza', 'Name of the person being baptized']),
      S(
        'title-text',
        ['Romanos 6:4', 'Romans 6:4'],
        [
          'Porque somos sepultados juntamente con él para muerte por el bautismo, a fin de que como Cristo resucitó de los muertos por la gloria del Padre, así también nosotros andemos en vida nueva.',
          'Therefore we are buried with him by baptism into death: that like as Christ was raised up from the dead by the glory of the Father, even so we also should walk in newness of life.',
        ],
      ),
      S('image-text', ['¡Bienvenido a la familia!', 'Welcome to the family!'], ['Nombre', 'Name']),
    ],
  },
  {
    id: 'communion',
    name: ['Santa Cena', "Lord's Supper"],
    background: 'santa-cena',
    slides: [
      S('title', ['Santa Cena', "The Lord's Supper"], ['Haced esto en memoria de mí', 'This do in remembrance of me']),
      S(
        'title-text',
        ['Rito de humildad · Juan 13:14', 'Ordinance of humility · John 13:14'],
        [
          'Pues si yo, el Señor y el Maestro, he lavado vuestros pies, vosotros también debéis lavaros los pies los unos a los otros.',
          "If I then, your Lord and Master, have washed your feet; ye also ought to wash one another's feet.",
        ],
      ),
      S(
        'title-text',
        ['El pan · 1 Corintios 11:24', 'The bread · 1 Corinthians 11:24'],
        [
          'Tomad, comed; esto es mi cuerpo que por vosotros es partido; haced esto en memoria de mí.',
          'Take, eat: this is my body, which is broken for you: this do in remembrance of me.',
        ],
      ),
      S(
        'title-text',
        ['La copa · 1 Corintios 11:25', 'The cup · 1 Corinthians 11:25'],
        [
          'Esta copa es el nuevo pacto en mi sangre; haced esto todas las veces que la bebiereis, en memoria de mí.',
          'This cup is the new testament in my blood: this do ye, as oft as ye drink it, in remembrance of me.',
        ],
      ),
    ],
  },
  {
    id: 'wedding',
    name: ['Boda', 'Wedding'],
    background: 'destellos-dorados',
    slides: [
      S('title', ['Nombre y Nombre', 'Name and Name'], ['Unidos por Dios · fecha', 'Joined by God · date']),
      S(
        'title-text',
        ['Eclesiastés 4:12', 'Ecclesiastes 4:12'],
        [
          'Y si alguno prevaleciere contra uno, dos le resistirán; y cordón de tres dobleces no se rompe pronto.',
          'And if one prevail against him, two shall withstand him; and a threefold cord is not quickly broken.',
        ],
      ),
      S('image-text', ['Nuestra historia', 'Our story'], ['Cómo se conocieron', 'How they met']),
    ],
  },
  {
    id: 'dedication',
    name: ['Presentación de niños', 'Child dedication'],
    background: 'luz-celestial',
    slides: [
      S('title', ['Presentación de niños', 'Child dedication'], ['Nombre del niño o la niña', "The child's name"]),
      S(
        'title-text',
        ['Marcos 10:14', 'Mark 10:14'],
        [
          'Dejad a los niños venir a mí, y no se lo impidáis; porque de los tales es el reino de Dios.',
          'Suffer the little children to come unto me, and forbid them not: for of such is the kingdom of God.',
        ],
      ),
    ],
  },
  {
    id: 'welcome',
    name: ['Bienvenida', 'Welcome'],
    background: 'amanecer',
    slides: [
      S('title', ['¡Bienvenidos!', 'Welcome!'], ['Nos alegra que nos acompañe hoy', "We're glad you're here today"]),
      S(
        'title-text',
        ['Salmos 122:1', 'Psalm 122:1'],
        [
          'Yo me alegré con los que me decían: A la casa de Jehová iremos.',
          'I was glad when they said unto me, Let us go into the house of the LORD.',
        ],
      ),
    ],
  },
];

/** The colours worth one click behind a slide. */
export const SLIDE_COLOURS: { label: Pair; value: string }[] = [
  { label: ['Negro', 'Black'], value: '#0b0b0d' },
  { label: ['Azul noche', 'Night blue'], value: 'linear-gradient(160deg, #0f2a4a 0%, #071426 100%)' },
  { label: ['Vino', 'Wine'], value: 'linear-gradient(160deg, #4a1424 0%, #1e070e 100%)' },
  { label: ['Verde', 'Green'], value: 'linear-gradient(160deg, #173d2c 0%, #08180f 100%)' },
  { label: ['Dorado', 'Gold'], value: 'linear-gradient(160deg, #6b4e1c 0%, #2a1c07 100%)' },
  { label: ['Blanco', 'White'], value: '#f4f1ea' },
];

export const DEFAULT_BACKGROUND: CustomBackground = { kind: 'color', color: SLIDE_COLOURS[1].value };

export function blankSlide(background: CustomBackground = DEFAULT_BACKGROUND): CustomSlide {
  return {
    id: uid('sld'),
    layout: 'title',
    title: '',
    text: '',
    media: null,
    background,
    textColor: null,
    align: 'center',
  };
}

/**
 * A new set from a template. `backgroundPath` is the template's picture once
 * installed on this computer; without it the slides fall back to a colour.
 */
export function setFromTemplate(template: SlideTemplate | null, backgroundPath: string | null): SlideSet {
  const now = new Date().toISOString();
  const background: CustomBackground = backgroundPath
    ? { kind: 'image', src: backgroundPath }
    : DEFAULT_BACKGROUND;
  const slides = template
    ? template.slides.map((slide) => ({
        ...blankSlide(background),
        layout: slide.layout,
        title: pick(slide.title),
        text: pick(slide.text),
      }))
    : [blankSlide(background)];
  return {
    id: uid('set'),
    name: template ? pick(template.name) : pick(['Diapositivas nuevas', 'New slides']),
    slides,
    createdAt: now,
    updatedAt: now,
  };
}

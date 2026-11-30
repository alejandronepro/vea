/**
 * Ready-made announcements and tickers.
 *
 * Most weeks a church shows the same dozen notices: welcome, phones off, the
 * offering, the Wednesday prayer meeting. Each template is a starting point
 * the operator edits, not a fixed slide, so a church fills in its own times.
 *
 * Every string is a [Spanish, English] pair, chosen when it is picked, so the
 * template is in the language the app is in.
 */

import type { MessageSlideData, TickerPosition, TickerSpeed } from '../../shared/types';
import { DEFAULT_MESSAGE_STYLE } from '../../shared/schema';
import { getLanguage } from '../lib/i18n';

type Pair = readonly [string, string];
type Style = Omit<MessageSlideData, 'text'>;

export const pick = (pair: Pair): string => (getLanguage() === 'en' ? pair[1] : pair[0]);

export interface MessageTemplate {
  id: string;
  name: Pair;
  text: Pair;
  style: Style;
}

const style = (patch: Partial<Style>): Style => ({ ...DEFAULT_MESSAGE_STYLE, ...patch });

export const MESSAGE_TEMPLATES: MessageTemplate[] = [
  {
    id: 'welcome',
    name: ['Bienvenida', 'Welcome'],
    text: ['¡Bienvenidos a la casa de Dios!', 'Welcome to the house of God!'],
    style: style({ scale: 'xl', bold: true, scrim: 'shade' }),
  },
  {
    id: 'phones',
    name: ['Silenciar teléfonos', 'Phones off'],
    text: ['Por favor, silencie su teléfono durante el culto', 'Please silence your phone during the service'],
    style: style({ layout: 'lower-third', scale: 'md', scrim: 'solid' }),
  },
  {
    id: 'prayer',
    name: ['Oración', 'Prayer'],
    text: ['Momento de oración', 'Time of prayer'],
    style: style({ scale: 'lg', italic: true, scrim: 'shade' }),
  },
  {
    id: 'offering',
    name: ['Diezmos y ofrendas', 'Tithes and offerings'],
    text: ['Diezmos y ofrendas\n«Dios ama al dador alegre» — 2 Corintios 9:7', 'Tithes and offerings\n“God loves a cheerful giver” — 2 Corinthians 9:7'],
    style: style({ scale: 'lg', scrim: 'accent' }),
  },
  {
    id: 'sabbath-school',
    name: ['Escuela Sabática', 'Sabbath School'],
    text: ['Escuela Sabática', 'Sabbath School'],
    style: style({ layout: 'banner', scale: 'lg', bold: true, uppercase: true, scrim: 'solid' }),
  },
  {
    id: 'divine-service',
    name: ['Culto Divino', 'Divine Service'],
    text: ['Culto Divino', 'Divine Service'],
    style: style({ scale: 'xl', bold: true, uppercase: true }),
  },
  {
    id: 'visitors',
    name: ['Visitas', 'Visitors'],
    text: ['¿Nos visita por primera vez?\nPase a la mesa de recepción, ¡queremos conocerle!', 'Visiting for the first time?\nStop by the welcome desk, we would love to meet you!'],
    style: style({ scale: 'md', scrim: 'shade' }),
  },
  {
    id: 'birthday',
    name: ['Cumpleaños', 'Birthdays'],
    text: ['¡Feliz cumpleaños!', 'Happy birthday!'],
    style: style({ scale: 'xl', bold: true, color: '#F5A623' }),
  },
  {
    id: 'meeting',
    name: ['Próxima reunión', 'Next meeting'],
    text: ['Miércoles 7:00 p. m. · Culto de oración', 'Wednesday 7:00 pm · Prayer meeting'],
    style: style({ layout: 'lower-third', scale: 'md', bold: true, scrim: 'accent' }),
  },
  {
    id: 'baptism',
    name: ['Bautismo', 'Baptism'],
    text: ['Hoy celebramos un bautismo', 'Today we celebrate a baptism'],
    style: style({ scale: 'lg', scrim: 'shade' }),
  },
  {
    id: 'communion',
    name: ['Santa Cena', 'Communion'],
    text: ['Servicio de Santa Cena', 'Communion service'],
    style: style({ scale: 'lg', bold: true, scrim: 'shade' }),
  },
  {
    id: 'wifi',
    name: ['Wi-Fi', 'Wi-Fi'],
    text: ['Wi-Fi: Iglesia · Contraseña: ', 'Wi-Fi: Church · Password: '],
    style: style({ layout: 'lower-third', scale: 'sm', scrim: 'solid' }),
  },
];

export interface TickerTemplate {
  id: string;
  name: Pair;
  label: Pair;
  /** One notice per line. */
  text: Pair;
  position?: TickerPosition;
  speed?: TickerSpeed;
}

export const TICKER_TEMPLATES: TickerTemplate[] = [
  {
    id: 'week',
    name: ['Avisos de la semana', "This week's notices"],
    label: ['Avisos', 'Notices'],
    text: [
      'Miércoles 7:00 p. m. — Culto de oración\nViernes 7:00 p. m. — Recepción del sábado\nSábado 9:30 a. m. — Escuela Sabática',
      'Wednesday 7:00 pm — Prayer meeting\nFriday 7:00 pm — Welcoming the Sabbath\nSaturday 9:30 am — Sabbath School',
    ],
  },
  {
    id: 'welcome',
    name: ['Bienvenida', 'Welcome'],
    label: ['Bienvenidos', 'Welcome'],
    text: [
      'Gracias por acompañarnos hoy\nSi nos visita por primera vez, pase a la mesa de recepción\nPor favor, silencie su teléfono',
      'Thank you for joining us today\nVisiting for the first time? Stop by the welcome desk\nPlease silence your phone',
    ],
  },
  {
    id: 'live',
    name: ['Transmisión', 'Livestream'],
    label: ['En vivo', 'Live'],
    text: [
      'Síganos en YouTube y Facebook\nComparta el culto con sus amigos y familiares',
      'Follow us on YouTube and Facebook\nShare the service with your friends and family',
    ],
  },
  {
    id: 'offering',
    name: ['Ofrendas', 'Offerings'],
    label: ['Ofrendas', 'Offerings'],
    text: [
      'Puede devolver su diezmo y ofrenda en el sobre o en línea\n«Dios ama al dador alegre» — 2 Corintios 9:7',
      'You can return your tithe and offering in the envelope or online\n“God loves a cheerful giver” — 2 Corinthians 9:7',
    ],
  },
  {
    id: 'prayer',
    name: ['Pedidos de oración', 'Prayer requests'],
    label: ['Oración', 'Prayer'],
    text: [
      '¿Tiene un pedido de oración? Escríbalo en la tarjeta y déjelo en la mesa de recepción',
      'Do you have a prayer request? Write it on a card and leave it at the welcome desk',
    ],
  },
  {
    id: 'birthdays',
    name: ['Cumpleaños', 'Birthdays'],
    label: ['Cumpleaños', 'Birthdays'],
    text: [
      'Felicitamos a los hermanos que cumplen años esta semana',
      'Happy birthday to everyone celebrating this week',
    ],
    speed: 'slow',
  },
  {
    id: 'event',
    name: ['Evento especial', 'Special event'],
    label: ['Próximamente', 'Coming up'],
    text: [
      'Semana de oración · del lunes al sábado a las 7:00 p. m.\n¡Invite a un amigo!',
      'Week of prayer · Monday to Saturday at 7:00 pm\nBring a friend!',
    ],
  },
];

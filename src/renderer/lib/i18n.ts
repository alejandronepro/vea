/**
 * Translations.
 *
 * Spanish is written first in every entry because it is the language the app is
 * actually operated in; English is the secondary. Keys are typed, so a missing
 * or misspelled string is a compile error rather than a key leaking to screen.
 *
 * Copy rules followed here: sentence case, active verbs, and the same word for
 * the same action everywhere — the button says "Enviar", the confirmation says
 * "Enviado". Empty states say what to do next; errors say what to fix.
 */

import { useSyncExternalStore } from 'react';
import type { Language } from '../../shared/types';

const dict = {
  // ── Chrome ────────────────────────────────────────────────────────────────
  'app.name':            ['Vea', 'Vea'],
  'nav.hymnal':          ['Himnario', 'Hymnal'],
  'nav.bible':           ['Biblia', 'Bible'],
  'nav.assets':          ['Recursos', 'Assets'],
  'nav.messages':        ['Mensajes', 'Messages'],
  'nav.timer':           ['Cuenta regresiva', 'Countdown'],
  'nav.services':        ['Programas', 'Services'],
  'nav.settings':        ['Ajustes', 'Settings'],
  'nav.search':          ['Buscar en todo', 'Search everything'],

  // ── Monitors ──────────────────────────────────────────────────────────────
  'monitor.preview':     ['Preparado', 'Preview'],
  'monitor.program':     ['En pantalla', 'Program'],
  'monitor.onair':       ['AL AIRE', 'ON AIR'],
  'monitor.empty':       ['Pantalla en negro', 'Screen is black'],
  'monitor.nothingStaged': ['Nada preparado', 'Nothing staged'],
  'monitor.take':        ['Enviar', 'Take'],
  'monitor.takeHint':    ['Enviar a pantalla', 'Send to the screen'],
  'monitor.clear':       ['Vaciar', 'Clear'],
  'monitor.discard':     ['Descartar', 'Discard'],
  'monitor.openOutput':  ['Abrir pantalla', 'Open output'],
  'monitor.closeOutput': ['Cerrar pantalla', 'Close output'],
  'monitor.noOutput':    ['La pantalla de salida está cerrada', 'The output window is closed'],
  'monitor.floating':    ['Ventana flotante', 'Floating window'],
  'monitor.frozen':      ['CONGELADO', 'FROZEN'],
  'monitor.frozenHint':  ['La pantalla mantiene la imagen anterior. Toca para descongelar.', 'The screen is holding the previous picture. Click to thaw.'],
  'monitor.previewMuted':['El audio no se oye en la sala mientras lo revisas', 'Sound is not heard in the room while you review it'],

  // ── Transport ─────────────────────────────────────────────────────────────
  'transport.previous':  ['Anterior', 'Previous'],
  'transport.next':      ['Siguiente', 'Next'],
  'transport.play':      ['Reproducir', 'Play'],
  'transport.pause':     ['Pausar', 'Pause'],
  'transport.restart':   ['Desde el principio', 'Start over'],
  'transport.stop':      ['Terminar', 'End'],
  'transport.black':     ['Negro', 'Black'],
  'transport.freeze':    ['Congelar', 'Freeze'],
  'transport.idle':      ['Nada en pantalla', 'Nothing on screen'],
  'transport.goLive':    ['Comenzar programa', 'Start service'],
  'transport.elapsed':   ['Transcurrido', 'Elapsed'],
  'transport.slide':     ['Diapositiva', 'Slide'],
  'transport.freezeHint':['Mantiene la imagen en pantalla mientras preparas lo siguiente', 'Holds the picture on screen while you set up what comes next'],
  'transport.stopHint':  ['Termina el programa y vacía la pantalla', 'Ends the service and empties the screen'],
  'transport.blackHint': ['Deja la pantalla en negro sin perder la diapositiva', 'Blacks the screen without losing the slide'],

  // ── Hymnal ────────────────────────────────────────────────────────────────
  'hymnal.search':       ['Número, título o letra', 'Number, title or lyrics'],
  'hymnal.count':        ['himnos', 'hymns'],
  'hymnal.stanza':       ['Estrofa', 'Stanza'],
  'hymnal.chorus':       ['Coro', 'Chorus'],
  'hymnal.titleSlide':   ['Portada', 'Title'],
  'hymnal.track':        ['Pista', 'Track'],
  'hymnal.instrumental': ['Instrumental', 'Instrumental'],
  'hymnal.sung':         ['Cantado', 'Sung'],
  'hymnal.noTrack':      ['Sin pista', 'No track'],
  'hymnal.autoplay':     ['Avanzar con la música', 'Follow the music'],
  'hymnal.empty':        ['Busca un himno por número o por su primera línea.', 'Find a hymn by number or first line.'],
  'hymnal.noResults':    ['Ningún himno coincide.', 'No hymn matches that.'],
  'hymnal.category':     ['Categoría', 'Category'],
  'hymnal.recent':       ['Recientes', 'Recent'],
  'hymnal.recentOne':    ['Usado hace poco', 'Used recently'],
  'hymnal.lyricsOnly':   ['Solo letra', 'Lyrics only'],
  'hymnal.lyricsOnlyHint': ['Sin pista: tú pasas las diapositivas.', 'No track: you advance the slides.'],
  'hymnal.sendSlide':    ['Enviar esta diapositiva', 'Send this slide'],
  'hymnal.sendSection':  ['Enviar desde aquí', 'Send from here'],
  'hymnal.slidesIn':     ['diapositivas', 'slides'],
  'hymnal.allCategories':['Todas', 'All'],
  'hymnal.openHymn':     ['Abrir el himno', 'Open the hymn'],
  'hymnal.recentEmpty':  ['Los himnos que uses irán apareciendo aquí.', 'The hymns you use will collect here.'],
  'hymnal.browseAll':    ['Ver el himnario completo', 'Browse the whole hymnal'],
  'hymnal.stanzaCount':  ['estrofas', 'stanzas'],

  // ── Bible ─────────────────────────────────────────────────────────────────
  'bible.search':        ['Referencia o texto — "Juan 3:16"', 'Reference or text — "John 3:16"'],
  'bible.oldTestament':  ['Antiguo Testamento', 'Old Testament'],
  'bible.newTestament':  ['Nuevo Testamento', 'New Testament'],
  'bible.chapter':       ['Capítulo', 'Chapter'],
  'bible.chapterShort':  ['Cap.', 'Ch.'],
  'bible.versesShort':   ['Vers.', 'Verses'],
  'bible.verse':         ['Versículo', 'Verse'],
  'bible.versions':      ['Versiones', 'Versions'],
  'bible.selected':      ['seleccionados', 'selected'],
  'bible.clearSelection':['Quitar selección', 'Clear selection'],
  'bible.empty':         ['Elige un libro para leer.', 'Pick a book to read.'],
  'bible.searchEmpty':   ['Nada coincide con esa búsqueda.', 'Nothing matches that search.'],
  'bible.searching':     ['Buscando…', 'Searching…'],
  'bible.oneVersePerSlide': ['Un versículo por diapositiva', 'One verse per slide'],
  'bible.perSlide':      ['Uno por diapositiva', 'One per slide'],
  'bible.together':      ['Todos juntos', 'All together'],
  'bible.book':          ['Libro', 'Book'],
  'bible.verses':        ['Versículos', 'Verses'],
  'bible.wholeChapter':  ['Todo el capítulo', 'Whole chapter'],
  'bible.searchText':    ['Buscar este texto', 'Search for this text'],
  'bible.previousChapter': ['Capítulo anterior', 'Previous chapter'],
  'bible.nextChapter':   ['Capítulo siguiente', 'Next chapter'],
  'bible.previousVerse': ['Versículo anterior', 'Previous verse'],
  'bible.nextVerse':     ['Versículo siguiente', 'Next verse'],
  'bible.hidePanes':     ['Ocultar libros y capítulos', 'Hide books and chapters'],
  'bible.showPanes':     ['Mostrar libros y capítulos', 'Show books and chapters'],
  'bible.selectAll':     ['Seleccionar el capítulo', 'Select the chapter'],
  'bible.refHint':       ['Tab avanza · Esc retrocede · Enter envía', 'Tab moves on · Esc goes back · Enter sends'],
  'bible.liveHint':      ['↑↓ versículo · ←→ capítulo', '↑↓ verse · ←→ chapter'],

  // ── Assets ────────────────────────────────────────────────────────────────
  'assets.library':      ['Mis recursos', 'My assets'],
  'assets.browse':       ['Explorar el equipo', 'Browse this computer'],
  'assets.add':          ['Añadir archivos', 'Add files'],
  'assets.empty':        ['Arrastra imágenes o videos aquí, o añádelos desde el equipo.', 'Drag images or video here, or add them from this computer.'],
  'assets.browseEmpty':  ['Esta carpeta no tiene imágenes ni videos.', 'This folder has no images or video.'],
  'assets.setHouse':     ['Usar como fondo de casa', 'Use as house background'],
  'assets.houseBackground': ['Fondo de casa', 'House background'],
  'assets.remove':       ['Quitar de mis recursos', 'Remove from my assets'],
  'assets.asBackdrop':   ['Poner de fondo', 'Set as backdrop'],
  'assets.clearBackdrop':['Quitar el fondo', 'Clear the backdrop'],
  'assets.noBackdrop':   ['Ninguno', 'None'],
  'assets.backdropNow':  ['Fondo', 'Backdrop'],
  'assets.filterAll':    ['Todo', 'All'],
  'assets.filterImages': ['Imágenes', 'Images'],
  'assets.filterVideo':  ['Video', 'Video'],
  'assets.search':       ['Buscar por nombre', 'Search by name'],
  'assets.noMatches':    ['Ningún archivo coincide.', 'No file matches that.'],
  'assets.inUse':        ['De fondo', 'Backdrop'],
  'assets.loop':         ['Repetir', 'Loop'],
  'assets.mute':         ['Silenciar', 'Mute'],
  'assets.addToService': ['Añadir al programa', 'Add to service'],
  'assets.missing':      ['El archivo ya no está en esa ubicación.', 'That file is no longer at that location.'],

  // ── Messages ──────────────────────────────────────────────────────────────
  'messages.text':       ['Mensaje', 'Message'],
  'messages.placeholder':['Escribe lo que aparecerá en pantalla…', 'Type what the screen will say…'],
  'messages.layout':     ['Presentación', 'Layout'],
  'messages.full':       ['Pantalla completa', 'Full screen'],
  'messages.lowerThird': ['Banda inferior', 'Lower third'],
  'messages.ticker':     ['Cinta', 'Ticker'],
  'messages.size':       ['Tamaño', 'Size'],
  'messages.emphasis':   ['Énfasis', 'Emphasis'],
  'messages.presets':    ['Guardados', 'Saved'],
  'messages.save':       ['Guardar mensaje', 'Save message'],
  'messages.presetsEmpty': ['Guarda los avisos que repites cada semana.', 'Save the notices you repeat each week.'],
  'messages.banner':     ['Franja superior', 'Top banner'],
  'messages.align':      ['Alineación', 'Alignment'],
  'messages.alignLeft':  ['Izquierda', 'Left'],
  'messages.alignCenter':['Centro', 'Centre'],
  'messages.alignRight': ['Derecha', 'Right'],
  'messages.position':   ['Posición', 'Position'],
  'messages.top':        ['Arriba', 'Top'],
  'messages.middle':     ['Centro', 'Middle'],
  'messages.bottom':     ['Abajo', 'Bottom'],
  'messages.colour':     ['Color del texto', 'Text colour'],
  'messages.colourTheme':['Del tema', 'From the theme'],
  'messages.scrim':      ['Fondo tras el texto', 'Panel behind the text'],
  'messages.scrimGroup': ['Fondo', 'Panel'],
  'messages.typeGroup':  ['Texto', 'Text'],
  'messages.scrimNone':  ['Ninguno', 'None'],
  'messages.scrimShade': ['Sombreado', 'Shaded'],
  'messages.scrimSolid': ['Sólido', 'Solid'],
  'messages.scrimAccent':['Con acento', 'Accented'],
  'messages.lineHeight': ['Interlineado', 'Line spacing'],
  'messages.tickerSpeed':['Velocidad de la cinta', 'Ticker speed'],
  'messages.preview':    ['Vista previa', 'Preview'],
  'messages.reset':      ['Restablecer', 'Reset'],
  'messages.options':    ['Opciones', 'Options'],
  'messages.update':     ['Actualizar el guardado', 'Update the saved one'],
  'messages.bold':       ['Negrita', 'Bold'],
  'messages.italic':     ['Cursiva', 'Italic'],
  'messages.caps':       ['Mayúsculas', 'Capitals'],
  'messages.more':       ['Más opciones', 'More options'],
  'messages.fewer':      ['Menos opciones', 'Fewer options'],

  // ── Countdown ─────────────────────────────────────────────────────────────
  'timer.minutes':       ['Minutos', 'Minutes'],
  'timer.start':         ['Iniciar', 'Start'],
  'timer.label':         ['Texto bajo el reloj', 'Text under the clock'],
  'timer.labelDefault':  ['El culto comienza en', 'The service begins in'],
  'timer.doneDefault':   ['Comenzamos', 'Beginning now'],
  'timer.done':          ['Texto al terminar', 'Text when it ends'],
  'timer.running':       ['En marcha', 'Running'],
  'timer.counts':        ['Cuenta', 'Counts'],
  'timer.duration':      ['Una duración', 'A duration'],
  'timer.untilTime':     ['Hasta cierta hora', 'Until a time'],
  'timer.optional':      ['Opcional', 'Optional'],
  'timer.clearText':     ['Quitar el texto', 'Remove the text'],
  'timer.extend':        ['Un minuto más', 'One minute more'],
  'timer.shorten':       ['Un minuto menos', 'One minute less'],
  'timer.setTime':       ['Escribe los minutos y los segundos', 'Type the minutes and seconds'],
  'timer.hint':          ['Toca cualquier cifra y escríbela, o escribe de corrido de izquierda a derecha.', 'Click any digit and type over it, or type straight through from the left.'],
  'timer.suggestStart':  ['El culto comienza en', 'The service begins in'],
  'timer.suggestReturn': ['Regresamos en', 'We are back in'],
  'timer.suggestEnds':   ['Terminamos en', 'We finish in'],
  'timer.minutesLabel':  ['min', 'min'],
  'timer.secondsLabel':  ['seg', 'sec'],
  'timer.presets':       ['Duraciones habituales', 'Usual durations'],
  'timer.onScreen':      ['Esto es lo que se verá', 'This is what will be seen'],
  'timer.suggestOffering': ['La ofrenda comienza en', 'The offering begins in'],
  'timer.suggestPrayer':   ['Oración en', 'Prayer in'],
  'timer.suggestClass':    ['Las clases comienzan en', 'Classes begin in'],
  'timer.suggestMusic':    ['Alabanza en', 'Praise in'],
  'timer.donePrefix':      ['Al llegar a cero', 'When it reaches zero'],
  'timer.doneSuggestBegin':   ['Comenzamos', 'Beginning now'],
  'timer.doneSuggestWelcome': ['Bienvenidos', 'Welcome'],
  'timer.doneSuggestReturn':  ['Ya regresamos', 'We are back'],
  'timer.doneSuggestSilence': ['Silencio, por favor', 'Silence, please'],
  'timer.templates':     ['Textos listos', 'Ready-made lines'],
  'timer.removeText':    ['Quitar', 'Remove'],
  'timer.look':          ['Aspecto del reloj', 'How the clock looks'],
  'timer.position':      ['Posición', 'Position'],
  'timer.colour':        ['Color del reloj', 'Clock colour'],
  'timer.warnColour':    ['Color del último minuto', 'Last-minute colour'],
  'timer.size':          ['Tamaño', 'Size'],
  'timer.caption':       ['El texto va', 'The caption goes'],
  'timer.captionAbove':  ['Encima', 'Above'],
  'timer.captionBelow':  ['Debajo', 'Below'],
  'timer.scrim':         ['Fondo tras el reloj', 'Panel behind the clock'],
  'timer.resetLook':     ['Restablecer el aspecto', 'Reset the look'],

  // ── Services ──────────────────────────────────────────────────────────────
  'service.new':         ['Nuevo programa', 'New service'],
  'service.rundown':     ['Orden del culto', 'Rundown'],
  'service.empty':       ['Añade himnos, lecturas y avisos desde la biblioteca.', 'Add hymns, readings and notices from the library.'],
  'service.noneSelected':['Elige o crea un programa para armar el orden del culto.', 'Pick or create a service to build a rundown.'],
  'service.listEmpty':   ['Aún no hay programas. Crea el primero.', 'No services yet. Create the first one.'],
  'service.rename':      ['Cambiar el nombre', 'Rename'],
  'service.duplicate':   ['Duplicar', 'Duplicate'],
  'service.archive':     ['Archivar', 'Archive'],
  'service.unarchive':   ['Desarchivar', 'Unarchive'],
  'service.delete':      ['Eliminar', 'Delete'],
  'service.archived':    ['Archivados', 'Archived'],
  'service.pin':         ['Fijar arriba', 'Pin to top'],
  'service.unpin':       ['Dejar de fijar', 'Unpin'],
  'service.date':        ['Fecha', 'Date'],
  'service.time':        ['Hora', 'Time'],
  'service.notes':       ['Notas', 'Notes'],
  'service.addTo':       ['Añadir al programa', 'Add to service'],
  'service.added':       ['Añadido al programa', 'Added to the service'],
  'service.skip':        ['Saltar', 'Skip'],
  'service.unskip':      ['No saltar', "Don't skip"],
  'service.removeCue':   ['Quitar', 'Remove'],
  'service.cueNote':     ['Nota para el operador', 'Note for the operator'],
  'service.untitled':    ['Programa sin nombre', 'Untitled service'],
  'service.newFolder':   ['Nueva carpeta', 'New folder'],
  'service.folderName':  ['Nombre de la carpeta', 'Folder name'],
  'service.renameFolder':['Cambiar el nombre de la carpeta', 'Rename the folder'],
  'service.deleteFolder':['Eliminar la carpeta', 'Delete the folder'],
  'service.deleteFolderHint': ['Lo que hay dentro sube un nivel; no se borra nada más.', 'What is inside moves up a level; nothing else is deleted.'],
  'service.allServices': ['Todos los programas', 'All services'],
  'service.emptyFolder': ['Esta carpeta está vacía. Crea un programa o una carpeta dentro.', 'This folder is empty. Create a service or a folder inside it.'],
  'service.nest':        ['Añadir este programa dentro del abierto', 'Add this service inside the open one'],
  'service.nested':      ['Programa anidado', 'Nested service'],
  'service.openHere':    ['Abrir este programa', 'Open this service'],
  'service.moveTo':      ['Mover a una carpeta', 'Move to a folder'],
  'service.moveHere':    ['Mover aquí el programa abierto', 'Move the open service here'],
  'service.inFolder':    ['En', 'In'],
  'service.browse':      ['Ver los programas', 'Browse services'],
  'service.cues':        ['elementos', 'items'],
  'service.restored':    ['Se recuperó el programa donde lo dejaste.', 'Picked the service back up where you left it.'],

  // ── Settings ──────────────────────────────────────────────────────────────
  'settings.general':    ['General', 'General'],
  'settings.output':     ['Pantalla de salida', 'Output screen'],
  'settings.type':       ['Tipografía de las diapositivas', 'Slide typography'],
  'settings.language':   ['Idioma', 'Language'],
  'settings.appearance': ['Apariencia', 'Appearance'],
  'settings.dark':       ['Oscura', 'Dark'],
  'settings.light':      ['Clara', 'Light'],
  'settings.display':    ['Pantalla', 'Display'],
  'settings.displayAuto':['La primera pantalla externa', 'The first external display'],
  'settings.openOnLaunch': ['Abrir la pantalla al iniciar', 'Open the output screen at launch'],
  'settings.previewFirst': ['Preparar antes de enviar', 'Stage before sending'],
  'settings.previewFirstHelp': ['Lo que elijas va primero a Preparado y solo sale a pantalla cuando pulsas Enviar.', 'What you pick goes to Preview first and only reaches the screen when you press Take.'],
  'settings.clock':      ['Reloj en pantalla', 'Clock on screen'],
  'settings.clockPosition': ['Posición del reloj', 'Clock position'],
  'settings.lyricSize':  ['Tamaño de la letra', 'Lyric size'],
  'settings.verseSize':  ['Tamaño del versículo', 'Verse size'],
  'settings.safeArea':   ['Margen seguro', 'Safe area'],
  'settings.textShadow': ['Sombra tras el texto', 'Shadow behind text'],
  'settings.showSlideLabel': ['Marcar estrofa y coro', 'Mark stanza and chorus'],
  'settings.showReference': ['Mostrar la referencia', 'Show the reference'],
  'settings.bibleVersions': ['Versiones de la Biblia', 'Bible versions'],
  'settings.hymnTrack':  ['Pista del himnario', 'Hymnal track'],
  'settings.uiScale':    ['Tamaño del panel', 'Panel size'],
  'settings.uiScaleHelp': ['Agranda el texto y los controles de este panel. No cambia la pantalla de salida.', 'Grows the text and controls of this panel. It does not change the output screen.'],
  'settings.scaleCompact': ['Compacto', 'Compact'],
  'settings.scaleNormal':  ['Normal', 'Normal'],
  'settings.scaleLarge':   ['Grande', 'Large'],
  'settings.scaleXLarge':  ['Muy grande', 'Extra large'],
  'settings.hymnAutoplay': ['Avanzar las diapositivas con la música', 'Advance slides with the music'],
  'settings.clearAfterHymn': ['Vaciar la pantalla al terminar el himno', 'Clear the screen when the hymn ends'],
  'settings.clearAfterHymnHelp': ['La pantalla se funde a negro cuando la pista llega al final.', 'The screen fades to black when the recording reaches its end.'],
  'settings.hymnLead':   ['Adelanto de la letra', 'Lyric read-ahead'],
  'settings.hymnLeadHelp': ['Cada línea ya aparece antes de cantarse. Súbelo si la congregación necesita más tiempo para leer.', 'Each line already appears before it is sung. Raise this if the congregation needs more time to read.'],
  'settings.hymnLeadNormal': ['Normal', 'Normal'],
  'settings.data':       ['Datos', 'Data'],
  'settings.dataFolder': ['Carpeta de datos', 'Data folder'],
  'settings.revealData': ['Abrir la carpeta', 'Open the folder'],
  'settings.about':      ['Acerca de', 'About'],
  'settings.navType':    ['Tipografía', 'Typography'],
  'settings.navColours': ['Colores', 'Colours'],
  'settings.navBible':   ['Biblia', 'Bible'],
  'settings.colours':    ['Colores de las diapositivas', 'Slide colours'],
  'settings.textColour': ['Color del texto', 'Text colour'],
  'settings.accentColour': ['Color de acento', 'Accent colour'],
  'settings.backdropColour': ['Color del fondo', 'Backdrop colour'],
  'settings.backdropHint': ['Se ve solo cuando no hay imagen ni vídeo detrás de la diapositiva.', 'Seen only when no image or video sits behind the slide.'],
  'settings.uppercase':  ['Letra en mayúsculas', 'Set lyrics in capitals'],
  'settings.font':       ['Tipo de letra', 'Typeface'],
  'settings.resetColours': ['Restablecer los colores', 'Reset the colours'],
  'settings.hymnal':     ['Himnario', 'Hymnal'],
  'settings.keyboard':   ['Teclado', 'Keyboard'],
  'settings.keyboardHint': ['Pulsa ? en cualquier momento para ver esta lista.', 'Press ? at any time to see this list.'],
  'settings.resetTheme': ['Restablecer la tipografía', 'Reset typography'],

  // ── Command palette ───────────────────────────────────────────────────────
  'palette.placeholder': ['Busca un himno, una referencia, un recurso o un programa…', 'Search a hymn, a reference, an asset or a service…'],
  'palette.hymns':       ['Himnos', 'Hymns'],
  'palette.bible':       ['Biblia', 'Bible'],
  'palette.assets':      ['Recursos', 'Assets'],
  'palette.services':    ['Programas', 'Services'],
  'palette.actions':     ['Acciones', 'Actions'],
  'palette.recent':      ['Recientes', 'Recent'],
  'palette.noResults':   ['Nada coincide. Prueba con un número o una referencia.', 'Nothing matches. Try a number or a reference.'],

  // ── Shared ────────────────────────────────────────────────────────────────
  'common.send':         ['Enviar', 'Send'],
  'common.sent':         ['Enviado a pantalla', 'Sent to the screen'],
  'common.stage':        ['Preparar', 'Stage'],
  'common.staged':       ['Preparado', 'Staged'],
  'common.cancel':       ['Cancelar', 'Cancel'],
  'common.save':         ['Guardar', 'Save'],
  'common.delete':       ['Eliminar', 'Delete'],
  'common.undo':         ['Deshacer', 'Undo'],
  'common.close':        ['Cerrar', 'Close'],
  'common.back':         ['Atrás', 'Back'],
  'common.of':           ['de', 'of'],
  'common.today':        ['Hoy', 'Today'],
  'common.keyboard':     ['Atajos del teclado', 'Keyboard shortcuts'],
  'common.errorTitle':   ['Vea encontró un problema', 'Vea hit a problem'],
  'common.errorBody':    ['La pantalla de salida sigue mostrando lo último que enviaste. Recarga el panel para continuar.', 'The output screen still shows what you last sent. Reload the control panel to carry on.'],
  'common.reload':       ['Recargar el panel', 'Reload the panel'],
} satisfies Record<string, readonly [string, string]>;

export type MessageKey = keyof typeof dict;

let current: Language = 'es';

const listeners = new Set<() => void>();

export function setLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  document.documentElement.lang = language;
  listeners.forEach((listener) => listener());
}

export function t(key: MessageKey): string {
  const entry = dict[key];
  return current === 'en' ? entry[1] : entry[0];
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): Language {
  return current;
}

/**
 * Subscribe a component to the current language.
 *
 * `t()` reads module state, which React cannot see. Calling this once at the
 * root is enough: a language change re-renders the root, and since nothing in
 * the tree is memoised, every `t()` below it is re-evaluated. Components that
 * mount outside that tree would need their own call.
 */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

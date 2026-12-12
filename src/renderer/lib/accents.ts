/**
 * Accents for Spanish text typed in a hurry.
 *
 * Names and roles for the livestream are typed live, often without accents
 * ("Rodriguez", "Musica especial"), and the whole congregation at home reads
 * them. A system spellchecker depends on the dictionaries Windows has, and
 * only underlines; this knows the words a church types and offers the fix.
 *
 * Only words whose unaccented form is never right are listed: "esta" /
 * "está", "el" / "él", "solo", "mas" and the like are left alone, because
 * either spelling can be correct.
 */

const WORDS = `
Rodríguez González Martínez López Pérez Sánchez Ramírez Hernández García Gómez Díaz Fernández Jiménez Álvarez
Gutiérrez Domínguez Vásquez Vázquez Márquez Suárez Benítez Muñoz Núñez Ibáñez Castañeda Velásquez Méndez
Chávez Juárez Sáenz Estévez Báez Galván Guzmán Beltrán Rincón Calderón León Rendón Monzón Ramón
José María Jesús Ángel Ángela Andrés Adrián Martín Iván Héctor Víctor Óscar César Simón Joaquín Sebastián Nicolás
Tomás Lucía Sofía Mónica Verónica Belén Inés Raúl Rubén Julián Damián Fabián Germán Hernán Esteban Elías Isaías Jonatán
Matías Moisés Josué Efraín Abraham Ezequías Jeremías Nehemías Zacarías Malaquías Tobías Débora Rubí Noé Abigaíl Saúl
Jacob Benjamín Rocío Bárbara Mariángeles Ramón Asunción Concepción Encarnación Purificación Ascensión
Génesis Éxodo Levítico Números Deuteronomio Josué Rut Nehemías Eclesiastés Cantares Isaías Jeremías Ezequiel Oseas
Abdías Miqueas Habacuc Sofonías Hageo Zacarías Malaquías Mateo Romanos Gálatas Efesios Filipenses Colosenses
Tesalonicenses Timoteo Hebreos Santiago Apocalipsis Pedro
día días sábado sábados miércoles jóvenes joven música músico especial bíblica bíblico biblia oración oraciones
predicación predicador alabanza adoración bendición bendiciones reunión reuniones comunión santificación salvación
redención resurrección congregación misión misiones visión ofrenda acción gracias edificación educación
evangelización instrucción lección lecciones canción canciones meditación invitación consagración dedicación
presentación bautismo bautismal semana próximo próxima último última también después además aquí allí así
pastor pastora anciano diácono diaconisa diáconos diaconisas director directora ministerio ministerios
Adventista adventista Séptimo séptimo Día iglesia Iglesia Cristo Espíritu espíritu Señor señor Dios Jesús Jehová
corazón razón perdón jardín camión árbol fácil difícil útil ángel ángeles mamá sofá café
niño niña niños niñas señora señoras señores compañía bienvenida bienvenidos bienvenido
pequeño pequeña pequeños mañana mañanas año años español cumpleaños enseñanza
página número números título títulos capítulo capítulos versículo versículos cántico cánticos
himno himnos coro dúo trío cuarteto órgano teclado matrimonio matrimonios
sermón mensaje oración intercesión petición peticiones acción tradición celebración graduación
Sábado Miércoles Lectura lectura histórico historia Escuela escuela sabática sabático evangelística
`;

/** Every accented word, keyed by its plain lowercase form. */
const BY_PLAIN = new Map<string, string>();
for (const word of WORDS.split(/\s+/)) {
  const plain = fold(word);
  if (!word || plain === word.toLowerCase()) continue;
  // The lowercase form wins over a capitalised one; capitals are put back from what was typed.
  if (!BY_PLAIN.has(plain) || word === word.toLowerCase()) BY_PLAIN.set(plain, word.toLowerCase());
}

function fold(word: string): string {
  return word.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Spanish words ending in -cion / -sion always carry the accent in the singular. */
function bySuffix(plain: string): string | null {
  if (plain.length > 4 && /cion$/.test(plain)) return plain.replace(/cion$/, 'ción');
  if (plain.length > 5 && /sion$/.test(plain)) return plain.replace(/sion$/, 'sión');
  return null;
}

/** The fix with the typed word's capitals: "RODRIGUEZ" → "RODRÍGUEZ", "rodriguez" → "rodríguez". */
function withCase(typed: string, fixed: string): string {
  if (typed === typed.toUpperCase() && typed.length > 1) return fixed.toUpperCase();
  const chars = [...fixed];
  return [...typed].map((c, i) => (c === c.toUpperCase() && c !== c.toLowerCase() ? (chars[i] ?? '').toUpperCase() : chars[i] ?? '')).join('') +
    chars.slice([...typed].length).join('');
}

export interface AccentFix {
  from: string;
  to: string;
}

/** The words in `text` that are missing an accent, each once, in order. */
export function accentFixes(text: string): AccentFix[] {
  const out: AccentFix[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(/[\p{L}]+/gu)) {
    const typed = match[0];
    const plain = fold(typed);
    // Already accented as typed, or not a word this knows.
    if (typed.toLowerCase() !== plain) continue;
    const fixed = BY_PLAIN.get(plain) ?? bySuffix(plain);
    if (!fixed || fixed === plain) continue;
    const to = withCase(typed, fixed);
    if (seen.has(typed)) continue;
    seen.add(typed);
    out.push({ from: typed, to });
  }
  return out;
}

/** `text` with every fix applied, whole words only. */
export function applyAccentFixes(text: string, fixes: AccentFix[] = accentFixes(text)): string {
  const map = new Map(fixes.map((f) => [f.from, f.to]));
  return text.replace(/[\p{L}]+/gu, (word) => map.get(word) ?? word);
}

import type { BodyKey, Chart } from '../calc/types';
import { conjunctionContacts, formatOrb, isConjunctionRule, type ConjunctionContact } from '../data/conjunctions';
import { bodyMeta } from '../data/planets';
import { signMeta } from '../data/signs';
import { resolvePlacement, hasAny, type LinkRule } from '../data/links';
import { textGlyph } from '../data/format';
import '../theme/conjunctions.css';

const ORDINALS = [
  'Prima', 'Seconda', 'Terza', 'Quarta', 'Quinta', 'Sesta',
  'Settima', 'Ottava', 'Nona', 'Decima', 'Undicesima', 'Dodicesima',
];

/**
 * "Approfondimenti" — one card per placement that has an article behind it.
 *
 * This is the primary surface for the links rather than the positions table:
 * the table already drops a column on narrow screens, and these are the reading
 * invitations, not reference data.
 *
 * Placements with no rule render nothing at all — no dead links, no "in arrivo".
 */
export function renderDeepDive(
  chart: Chart,
  rules: readonly LinkRule[],
  opts: { timeUnknown?: boolean } = {},
): HTMLElement | null {
  if (!rules.length) return null;

  const cards: HTMLElement[] = [];

  for (const position of chart.positions) {
    const links = resolvePlacement(rules, position.body, position.sign, position.house);
    if (!hasAny(links)) continue;

    const meta = bodyMeta(position.body);
    const sign = signMeta(position.sign);

    const card = el('article', { class: 'amata-tn__dd-card' });

    const head = el('h4', { class: 'amata-tn__dd-head' });
    const glyph = el('span', { class: 'amata-tn__dd-glyph' });
    glyph.textContent = textGlyph(meta.symbol); // 0.6.1 (#3133)
    head.appendChild(glyph);
    const name = el('span');
    name.textContent = `${meta.nameIt} in ${sign.nameIt}`;
    head.appendChild(name);
    const house = el('span', { class: 'amata-tn__dd-house' });
    house.textContent = `${ORDINALS[position.house - 1] ?? position.house} Casa`;
    head.appendChild(house);
    card.appendChild(head);

    const list = el('div', { class: 'amata-tn__dd-links' });
    if (links.sign) list.appendChild(linkEl(links.sign.url, links.sign.label));
    if (links.house) list.appendChild(linkEl(links.house.url, links.house.label));
    card.appendChild(list);

    cards.push(card);
  }

  // 0.8.9 (task 3786): Amata's conjunction readings — an asteroid, then a fixed star, within 1° of an angle or a
  // planet — one card each, after the planets, in the same grid and the same look. Nothing without a contact.
  const contacts = conjunctionContacts(chart, rules, { timeUnknown: opts.timeUnknown === true });
  for (const c of contacts) cards.push(conjunctionCard(c));

  if (!cards.length) return null;

  const section = el('section', { class: 'amata-tn__deep-dive' });
  const title = el('h3', { class: 'amata-tn__dd-title' });
  title.textContent = 'Approfondisci il tuo tema';
  section.appendChild(title);

  const unknown = opts.timeUnknown === true;
  const intro = el('p', { class: 'amata-tn__dd-intro' });
  intro.textContent =
    'Ogni posizione va letta dentro il tema completo. Questi articoli spiegano il significato di ciascun pianeta nel segno e nella casa che occupa.' +
    (contacts.length ? ' ' + (unknown ? CONJUNCTION_INTRO_NO_TIME : CONJUNCTION_INTRO) : '');
  section.appendChild(intro);
  // with no birth time, one plain line says why the cardini and the Moon have no conjunction cards (only when the
  // table has conjunction readings at all)
  if (unknown && rules.some(isConjunctionRule)) {
    const note = el('p', { class: 'amata-tn__dd-note' });
    note.textContent = CONJUNCTION_NOTE_NO_TIME;
    section.appendChild(note);
  }

  const grid = el('div', { class: 'amata-tn__dd-grid' });
  for (const c of cards) grid.appendChild(c);
  section.appendChild(grid);

  return section;
}

/** 0.8.9: the sentence added to the intro when the chart has conjunction readings (copywriter's final copy, COPY-0.8.9 rows 1-2). */
const CONJUNCTION_INTRO =
  'Le ultime schede riguardano gli asteroidi e le stelle fisse che, nel tuo tema, sono in congiunzione con un pianeta o un cardine, entro circa un grado.';
const CONJUNCTION_INTRO_NO_TIME =
  'Le ultime schede riguardano gli asteroidi e le stelle fisse che, nel tuo tema, sono in congiunzione con un pianeta, entro circa un grado.';
/** 0.8.9: under the intro when the birth time is unknown (COPY-0.8.9 row 5, with the reviewer's correction). */
const CONJUNCTION_NOTE_NO_TIME =
  "Senza l'ora di nascita non mostriamo le congiunzioni con i cardini e con la Luna: la loro posizione cambia troppo nell'arco della giornata.";

/** 0.8.9: one conjunction reading as a card: glyph (asteroids only), her heading, the orb; the link to the reading. */
function conjunctionCard(c: ConjunctionContact): HTMLElement {
  const card = el('article', { class: 'amata-tn__dd-card' });
  const head = el('h4', { class: 'amata-tn__dd-head' });
  if (c.kind === 'asteroid') {
    const glyph = el('span', { class: 'amata-tn__dd-glyph', 'aria-hidden': 'true' });
    glyph.textContent = textGlyph(bodyMeta(c.who as BodyKey).symbol);
    head.appendChild(glyph);
  }
  const name = el('span');
  name.textContent = c.label;
  head.appendChild(name);
  // the planet cards' chip look; dd-orb puts it on its own line, without the leading "·" (QA L1, conjunctions.css)
  const orb = el('span', { class: 'amata-tn__dd-house amata-tn__dd-orb' });
  orb.textContent = `orbita ${formatOrb(c.orb)}`;
  head.appendChild(orb);
  card.appendChild(head);

  const list = el('div', { class: 'amata-tn__dd-links' });
  list.appendChild(linkEl(c.url, 'Leggi il significato'));
  card.appendChild(list);
  return card;
}

function linkEl(url: string, label: string): HTMLElement {
  // New tab — see the note in PositionsTable.miniLink: leaving the page throws the
  // calculated chart away, and the reader would have to re-enter their birth data.
  const a = el('a', {
    class: 'amata-tn__dd-link',
    href: url,
    target: '_blank',
    rel: 'noopener noreferrer',
  });
  a.textContent = label;
  const arrow = el('span', { class: 'amata-tn__dd-arrow', 'aria-hidden': 'true' });
  arrow.textContent = '→';
  a.appendChild(arrow);
  return a;
}

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

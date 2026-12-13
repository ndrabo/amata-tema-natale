import {
  calculateAscendant, calculateWithoutTime, edgeSign, wholeDegree,
  type AscendantResult, type DayPoint, type NoTimeResult, type RulerPlacement, type SignPoint,
} from '../calc/ascendant';
import type { BirthData, SignKey } from '../calc/types';
import { signMeta } from '../data/signs';
import { bodyMeta } from '../data/planets';
import { isSafeUrl, readRules, resolvePlacement, type LinkRule } from '../data/links';
import { BirthForm } from './BirthForm';
import type { SelectedPlace } from './PlaceAutocomplete';
import { renderShare, type ShareConfig } from './share';
import {
  formatBirth, modifyButton, overlapNotice, scrollBehaviour, showResultHideForm, writeHandoff,
} from './ChartApp';

/**
 * Ascendant calculator (0.6.0) — the `amata_ascendant` widget.
 *
 * Same engine, place search, time-zone and clock-change handling as the full natal
 * chart. The result, in SEO's order (by search volume): the Ascendant first and
 * largest, with its degree and its ruling planet(s) in sign and house; then the Moon;
 * then the zodiac sign (the Sun); under them, smaller, the Descendant. Each links to
 * Amata's reading; then a share card and the next steps. No wheel. Every sentence is
 * Amata's copy, Part B (calcolatore-ascendente-copy.md, 2026-11-20).
 *
 * Without a birth time (Part B): no Ascendant, no Descendant, no ruler — the line that
 * says why takes the Ascendant's place, and only the Moon and the zodiac sign are
 * shown, each judged over the whole day ("passata da X a Y" when it changed sign).
 *
 * Nothing from this form is stored or sent: no localStorage, no cookie, no request
 * carrying it. The one exception is the visitor's own click on "Calcola il tuo tema
 * natale completo", which hands the birth to that page through the tab's
 * sessionStorage (read once and deleted there — ChartApp.takeHandoff).
 */

/** Per-sign reading urls, already resolved by the server (Widget_Ascendant): a sign
 * whose page is not published is absent. */
export interface ReadingTarget {
  bySign?: Partial<Record<SignKey, string>>;
  /** no pattern set: use the Approfondimenti table, as the full chart does */
  useTable?: boolean;
}

export interface NextItem {
  text: string;
  url: string;
  primary?: boolean;
  /** carry the birth to the full chart (sessionStorage hand-off) */
  prefill?: boolean;
}

export interface FormTexts {
  title?: string;
  timeHint?: string;
  placeHint?: string;
  unknownTimeText?: string;
  unknownTimeAction?: { text: string; href: string };
  submit?: string;
  placeMissing?: string;
}

export interface AscendantConfig {
  showSunMoon: boolean;
  /** heading over the result; '' = "Il tuo Ascendente" */
  resultHeading?: string;
  form?: FormTexts;
  readings?: Partial<Record<'asc' | 'dsc' | 'sun' | 'moon', ReadingTarget>>;
  /** the Descendant's small line and link text */
  dsc?: { note?: string; linkText?: string };
  share?: ShareConfig;
  next?: { heading?: string; text?: string; items?: NextItem[] };
  /** Approfondimenti rules; defaults to the table the plugin localised */
  links?: readonly LinkRule[];
}

export const DEFAULT_ASC_CONFIG: AscendantConfig = {
  showSunMoon: true,
  readings: {},
  next: { items: [] },
};

export const DEFAULT_DSC_NOTE = "È il punto opposto all'Ascendente, dove comincia la settima casa: racconta come "
  + "incontri l'altro e che cosa vai a cercare in lui.";
export const DEFAULT_DSC_LINK = 'La settima casa e il Discendente';

type Body = 'asc' | 'dsc' | 'moon' | 'sun';
type Piece = string | { strong: string };

/** Part B: each sentence, with the sign in bold. */
const CARD: Record<Body, { label: string; lead: (sign: string, deg: number) => Piece[]; read: (sign: string) => string }> = {
  asc: { label: 'Ascendente', lead: (s, d) => ['Il tuo Ascendente è in ', { strong: s }, `, a ${d}°.`], read: (s) => `Leggi l'Ascendente ${s}` },
  moon: { label: 'Luna', lead: (s) => ['La tua Luna è in ', { strong: s }, '.'], read: (s) => `Leggi la Luna in ${s}` },
  sun: { label: 'Segno zodiacale (Sole)', lead: (s) => ['Il tuo segno zodiacale è ', { strong: s }, '.'], read: (s) => `Leggi il Sole in ${s}` },
  dsc: { label: 'Discendente', lead: (s) => ['Il tuo Discendente è in ', { strong: s }, '.'], read: () => DEFAULT_DSC_LINK },
};

const HOUSE_WORDS = ['prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava', 'nona',
  'decima', 'undicesima', 'dodicesima'];

/** "al Toro", "all'Ariete", "allo Scorpione", "ai Gemelli", "alla Vergine". */
const TO_SIGN: Record<SignKey, string> = {
  aries: "all'Ariete", taurus: 'al Toro', gemini: 'ai Gemelli', cancer: 'al Cancro', leo: 'al Leone',
  virgo: 'alla Vergine', libra: 'alla Bilancia', scorpio: 'allo Scorpione', sagittarius: 'al Sagittario',
  capricorn: 'al Capricorno', aquarius: "all'Acquario", pisces: 'ai Pesci',
};

function pieces(el: HTMLElement, parts: Piece[]): HTMLElement {
  for (const p of parts) {
    if (typeof p === 'string') el.appendChild(document.createTextNode(p));
    else { const b = document.createElement('strong'); b.textContent = p.strong; el.appendChild(b); }
  }
  return el;
}

export function mountAscendantApp(root: HTMLElement, config: AscendantConfig): void {
  root.classList.add('amata-tn', 'amata-tn--asc');
  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'amata-tn__shell amata-tn__shell--asc';
  root.appendChild(shell);

  const formSection = document.createElement('section');
  formSection.className = 'amata-tn__form-section';
  formSection.id = `${root.id || 'amata-asc'}-form`;
  shell.appendChild(formSection);

  const resultSection = document.createElement('section');
  resultSection.className = 'amata-tn__chart-section amata-tn-asc';
  resultSection.setAttribute('hidden', '');
  shell.appendChild(resultSection);

  const t = config.form ?? {};
  const unknownTimeAction = t.unknownTimeAction ?? { text: 'Come trovare la tua ora di nascita', href: '#ora-di-nascita' };
  let place: SelectedPlace | null = null;
  const show = (birth: BirthData): void => {
    resultSection.removeAttribute('hidden');
    resultSection.innerHTML = '';
    const status = document.createElement('div');
    status.className = 'amata-tn__status';
    status.setAttribute('role', 'status');
    status.textContent = 'Calcolo in corso…';
    resultSection.appendChild(status);
    resultSection.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });

    const done = (): void => showResultHideForm(formSection, resultSection, resultSection.querySelector<HTMLElement>('.amata-tn__title'));
    const fail = (err: unknown): void => {
      console.error('[amata-tn] ascendant calculation failed:', err);
      resultSection.innerHTML = '';
      const error = document.createElement('div');
      error.className = 'amata-tn__error';
      error.setAttribute('role', 'alert');
      error.textContent = `Errore nel calcolo dell'Ascendente: ${err instanceof Error ? err.message : String(err)}`;
      resultSection.appendChild(error);
    };
    if (birth.timeUnknown) {
      const tz = place?.tz;
      if (!tz) { fail(new Error('fuso orario mancante')); return; }
      calculateWithoutTime(birth, tz)
        .then((r) => { renderNoTime(resultSection, formSection, r, config, unknownTimeAction); done(); })
        .catch(fail);
      return;
    }
    calculateAscendant(birth)
      .then((result) => { renderResult(resultSection, formSection, result, config, show, place); done(); })
      .catch(fail);
  };

  const form = new BirthForm({
    // the form starts empty: this mode reads and writes no saved chart
    defaults: undefined,
    houseSystem: 'placidus',
    allowHouseSwitch: false,
    requireTime: true,
    // without the time the Moon and the sign can still be shown — not when they are switched off
    allowNoTime: config.showSunMoon,
    title: t.title ?? 'Calcola il tuo Ascendente',
    timeHint: t.timeHint ?? "Scrivi l'ora riportata sull'atto di nascita: al fuso e all'ora legale pensa il calcolatore.",
    placeHint: t.placeHint ?? "Scegli la città dall'elenco: la longitudine conta quanto l'ora.",
    unknownTimeText: t.unknownTimeText,
    unknownTimeAction,
    submitLabel: (t.submit ?? '').trim() || "Calcola l'Ascendente",
    placeMissingText: t.placeMissing ?? "Scegli il luogo di nascita dall'elenco dei suggerimenti.",
    onSubmit: (birth, picked) => {
      place = picked;
      show(birth);
    },
  });
  formSection.appendChild(form.element);
}

function header(section: HTMLElement, formSection: HTMLElement, config: AscendantConfig, subtitleText: string): HTMLElement {
  const h = document.createElement('header');
  h.className = 'amata-tn__header';
  const inner = document.createElement('div');
  inner.className = 'amata-tn__header-inner';
  const titleWrap = document.createElement('div');
  titleWrap.className = 'amata-tn__title-wrap';
  const title = document.createElement('h2');
  title.className = 'amata-tn__title';
  title.textContent = (config.resultHeading ?? '').trim() || 'Il tuo Ascendente';
  const subtitle = document.createElement('p');
  subtitle.className = 'amata-tn__subtitle';
  subtitle.textContent = subtitleText;
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  inner.appendChild(titleWrap);
  inner.appendChild(modifyButton(formSection));
  h.appendChild(inner);
  section.appendChild(h);
  return h;
}

function renderResult(section: HTMLElement, formSection: HTMLElement, result: AscendantResult,
  config: AscendantConfig, show: (b: BirthData) => void, place: SelectedPlace | null): void {
  section.innerHTML = '';
  const h = header(section, formSection, config, formatBirth(result));
  const overlap = overlapNotice(result.birth, show);
  if (overlap) h.appendChild(overlap);
  if (result.polar) {
    const p = document.createElement('p');
    p.className = 'amata-tn__notice';
    p.setAttribute('role', 'note');
    p.textContent = "Oltre i circoli polari l'Ascendente si comporta in modo insolito, e alcune parti dello zodiaco "
      + 'non sorgono mai: leggi il risultato con cautela.';
    h.appendChild(p);
  }

  const rules = config.links && config.links.length ? config.links : readRules();
  const grid = document.createElement('div');
  grid.className = 'amata-tn-asc__results';
  grid.appendChild(ascCard(result, config, rules));
  if (config.showSunMoon) {
    grid.appendChild(smallCard(result.moon, config, rules));
    grid.appendChild(smallCard(result.sun, config, rules));
  }
  section.appendChild(grid);
  section.appendChild(dscStrip(result.dsc, config, rules));

  const share = config.share ? renderShare(result.asc.sign, config.share) : null;
  if (share) section.appendChild(share);

  const next = renderNext(config, result.birth, place);
  if (next) section.appendChild(next);
}

function cardShell(body: Body, sign: SignKey | null, main: boolean, extraClass = ''): HTMLElement {
  const card = document.createElement('article');
  card.className = `amata-tn-asc__card amata-tn-asc__card--${body}${main ? ' amata-tn-asc__card--main' : ''}${extraClass ? ` ${extraClass}` : ''}`;
  card.setAttribute('data-body', body);
  if (sign) card.setAttribute('data-sign', sign);
  const head = document.createElement('h3');
  head.className = 'amata-tn-asc__label';
  head.textContent = CARD[body].label;
  card.appendChild(head);
  return card;
}

/** The big sign under the label (decoration: the sentence below says it in full). */
function signLine(signs: SignKey[], degree?: number): HTMLElement {
  const line = document.createElement('p');
  line.className = 'amata-tn-asc__sign';
  line.setAttribute('aria-hidden', 'true');
  signs.forEach((s, i) => {
    const m = signMeta(s);
    if (i > 0) { const o = document.createElement('span'); o.className = 'amata-tn-asc__or'; o.textContent = 'o'; line.appendChild(o); }
    const glyph = document.createElement('span');
    glyph.className = `amata-tn-asc__glyph amata-tn-asc__glyph--${m.element}`;
    // U+FE0E = text presentation: twemoji (wp-emoji) skips the glyph, so the visitor's signs are never
    // fetched from s.w.org, and phones draw the Noto glyph instead of a colour emoji
    glyph.textContent = `${m.symbol}\uFE0E`;
    const name = document.createElement('span');
    name.className = 'amata-tn-asc__sign-name';
    name.textContent = m.nameIt;
    line.appendChild(glyph);
    line.appendChild(name);
  });
  if (degree !== undefined) {
    const d = document.createElement('span');
    d.className = 'amata-tn-asc__deg';
    d.textContent = `${degree}°`;
    line.appendChild(d);
  }
  return line;
}

function lead(body: Body, sign: SignKey, deg: number): HTMLElement {
  const p = document.createElement('p');
  p.className = 'amata-tn-asc__lead';
  return pieces(p, CARD[body].lead(signMeta(sign).nameIt, deg));
}

function readLink(text: string, url: string | null, cls = 'amata-tn-asc__read'): HTMLElement | null {
  if (!url) return null;
  const a = document.createElement('a');
  a.className = cls;
  a.href = url;
  const span = document.createElement('span');
  span.textContent = text;
  const arrow = document.createElement('span');
  arrow.className = 'amata-tn-asc__arrow';
  arrow.setAttribute('aria-hidden', 'true');
  // 0.6.1 (#3133): a no-break space ties the arrow to the last word, so a wrapped link never strands it
  arrow.textContent = `${String.fromCharCode(160)}→`;
  a.appendChild(span);
  a.appendChild(arrow);
  return a;
}

function ascCard(result: AscendantResult, config: AscendantConfig, rules: readonly LinkRule[]): HTMLElement {
  const p = result.asc;
  const deg = wholeDegree(p.signDegree);
  const card = cardShell('asc', p.sign, true);
  card.appendChild(signLine([p.sign]));
  card.appendChild(lead('asc', p.sign, deg));

  const ruler = document.createElement('p');
  ruler.className = 'amata-tn-asc__ruler';
  pieces(ruler, rulerPieces(result.rulers));
  card.appendChild(ruler);

  const edge = edgeSign(p);
  if (edge) {
    const near = document.createElement('p');
    near.className = 'amata-tn-asc__nearby';
    near.textContent = `Il tuo Ascendente è molto vicino ${TO_SIGN[edge.sign]}: con un errore di pochi minuti sull'orario `
      + 'cambierebbe segno.';
    // 0.6.1 (#3131): the invitation only when there is a page to open — never a sentence with nothing to click
    const other = readingUrl('asc', edge.sign, config, rules);
    if (other) {
      near.appendChild(document.createTextNode(' '));
      const a = document.createElement('a');
      a.className = 'amata-tn-asc__nearby-link';
      a.href = other;
      a.textContent = 'Leggi anche quella pagina.';
      near.appendChild(a);
    }
    card.appendChild(near);
  }

  if (config.showSunMoon && result.sun.sign === p.sign && !result.polar) {
    const dawn = document.createElement('p');
    dawn.className = 'amata-tn-asc__aside';
    dawn.textContent = "Il tuo Sole è nello stesso segno dell'Ascendente: sei nato nelle ore intorno all'alba.";
    card.appendChild(dawn);
  }

  const link = readLink(CARD.asc.read(signMeta(p.sign).nameIt), readingUrl('asc', p.sign, config, rules));
  if (link) card.appendChild(link);
  return card;
}

function smallCard(p: SignPoint, config: AscendantConfig, rules: readonly LinkRule[]): HTMLElement {
  const body = p.body as 'moon' | 'sun';
  const card = cardShell(body, p.sign, false);
  card.appendChild(signLine([p.sign]));
  card.appendChild(lead(body, p.sign, wholeDegree(p.signDegree)));
  const link = readLink(CARD[body].read(signMeta(p.sign).nameIt), readingUrl(body, p.sign, config, rules));
  if (link) card.appendChild(link);
  return card;
}

/** Under the three cards, smaller: the sign opposite the Ascendant, at the same degree. */
function dscStrip(p: SignPoint, config: AscendantConfig, rules: readonly LinkRule[]): HTMLElement {
  const card = cardShell('dsc', p.sign, false, 'amata-tn-asc__card--strip');
  card.appendChild(signLine([p.sign], wholeDegree(p.signDegree)));
  card.appendChild(lead('dsc', p.sign, wholeDegree(p.signDegree)));
  const note = document.createElement('p');
  note.className = 'amata-tn-asc__note';
  note.textContent = (config.dsc?.note ?? '').trim() || DEFAULT_DSC_NOTE;
  card.appendChild(note);
  const link = readLink((config.dsc?.linkText ?? '').trim() || DEFAULT_DSC_LINK, readingUrl('dsc', p.sign, config, rules));
  if (link) card.appendChild(link);
  return card;
}

/** Part B: "Lo governa Marte, che nel tuo tema è in Capricorno, in decima casa." — and
 * both rulers for Scorpione, Acquario, Pesci. Planet names in bold. */
export function rulerPieces(rulers: readonly RulerPlacement[]): Piece[] {
  const where = (r: RulerPlacement): string => `in ${signMeta(r.sign).nameIt}, in ${HOUSE_WORDS[r.house - 1] ?? r.house} casa`;
  const name = (r: RulerPlacement): string => bodyMeta(r.body).nameIt;
  // 0.6.1 (#3132): "Lo governa il Sole", "Lo governa la Luna"; every planet name stays bare ("Lo governa Marte")
  const named = (r: RulerPlacement): string => (r.body === 'sun' ? 'il ' : r.body === 'moon' ? 'la ' : '');
  if (rulers.length === 1) {
    const r = rulers[0]!;
    return [`Lo governa ${named(r)}`, { strong: name(r) }, `, che nel tuo tema è ${where(r)}.`];
  }
  const modern = rulers.find((r) => r.role === 'modern')!;
  const classical = rulers.find((r) => r.role === 'classical')!;
  return ['Lo governano ', { strong: name(modern) }, ", nell'astrologia moderna, e ", { strong: name(classical) },
    `, nella tradizione classica: ${name(modern)} è ${where(modern)}; ${name(classical)} ${where(classical)}.`];
}

export function rulerText(rulers: readonly RulerPlacement[]): string {
  return rulerPieces(rulers).map((p) => (typeof p === 'string' ? p : p.strong)).join('');
}

/** No birth time (Part B): the line takes the Ascendant's place; Moon and sign over the day. */
function renderNoTime(section: HTMLElement, formSection: HTMLElement, r: NoTimeResult, config: AscendantConfig,
  action: { text: string; href: string }): void {
  section.innerHTML = '';
  const b = r.birth;
  const pad = (n: number): string => String(n).padStart(2, '0');
  const place = b.placeName ?? `${b.lat.toFixed(2)}°, ${b.lng.toFixed(2)}°`;
  header(section, formSection, config, `${pad(b.day)}.${pad(b.month)}.${b.year}, ora non nota — ${place}`);

  const rules = config.links && config.links.length ? config.links : readRules();
  const grid = document.createElement('div');
  grid.className = 'amata-tn-asc__results';

  const noAsc = cardShell('asc', null, true, 'amata-tn-asc__card--no-time');
  const line = document.createElement('p');
  line.className = 'amata-tn-asc__lead';
  line.textContent = (config.form?.unknownTimeText ?? '').trim()
    || "Senza l'ora non si può calcolare l'Ascendente: in un solo giorno sorgono tutti e dodici i segni. Cerca l'orario sulla copia integrale dell'atto di nascita, oppure calcola l'Ascendente all'inizio e alla fine della fascia in cui pensi di essere nato.";
  noAsc.appendChild(line);
  if (action.text.trim() && /^(#|\/|https?:\/\/)/i.test(action.href.trim())) {
    const a = readLink(action.text.trim(), action.href.trim());
    if (a) noAsc.appendChild(a);
  }
  grid.appendChild(noAsc);
  grid.appendChild(dayCard(r.moon, config, rules));
  grid.appendChild(dayCard(r.sun, config, rules));
  section.appendChild(grid);

  // no prefill without a time: the full chart's own form asks for it
  const next = renderNext(config, b, null);
  if (next) section.appendChild(next);
}

/** Part B: the twelve fixed transitions (always into the next sign), never built at runtime. */
export const TRANSITION: Readonly<Record<SignKey, string>> = {
  aries: "dall'Ariete al Toro", taurus: 'dal Toro ai Gemelli', gemini: 'dai Gemelli al Cancro',
  cancer: 'dal Cancro al Leone', leo: 'dal Leone alla Vergine', virgo: 'dalla Vergine alla Bilancia',
  libra: 'dalla Bilancia allo Scorpione', scorpio: 'dallo Scorpione al Sagittario',
  sagittarius: 'dal Sagittario al Capricorno', capricorn: "dal Capricorno all'Acquario",
  aquarius: "dall'Acquario ai Pesci", pisces: "dai Pesci all'Ariete",
};
const NEXT_SIGN: Readonly<Record<SignKey, SignKey>> = {
  aries: 'taurus', taurus: 'gemini', gemini: 'cancer', cancer: 'leo', leo: 'virgo', virgo: 'libra',
  libra: 'scorpio', scorpio: 'sagittarius', sagittarius: 'capricorn', capricorn: 'aquarius', aquarius: 'pisces', pisces: 'aries',
};

function dayCard(d: DayPoint, config: AscendantConfig, rules: readonly LinkRule[]): HTMLElement {
  const card = cardShell(d.body, d.signs.length === 1 ? d.signs[0]! : null, false);
  card.appendChild(signLine(d.signs));
  if (d.signs.length === 1) {
    card.appendChild(lead(d.body, d.signs[0]!, 0));
  } else {
    const [from, to] = d.signs as [SignKey, SignKey];
    const p = document.createElement('p');
    p.className = 'amata-tn-asc__lead amata-tn-asc__lead--changed';
    // the Sun and the Moon only move forward, so the second sign is always the next one
    const move = NEXT_SIGN[from] === to ? TRANSITION[from] : `da ${signMeta(from).nameIt} a ${signMeta(to).nameIt}`;
    p.textContent = d.body === 'moon'
      ? `Quel giorno la Luna è passata ${move}: senza l'ora non si può sapere in quale dei due segni si trova la tua.`
      : `Quel giorno il Sole è passato ${move}: senza l'ora non si può sapere quale dei due è il tuo segno zodiacale. `
        + "Con l'ora esatta, il calcolatore lo dice con certezza.";
    card.appendChild(p);
  }
  for (const s of d.signs) {
    const link = readLink(CARD[d.body].read(signMeta(s).nameIt), readingUrl(d.body, s, config, rules));
    if (link) card.appendChild(link);
  }
  return card;
}

/**
 * Where a result links. The server resolved the widget's url pattern for every sign
 * and dropped each one whose page is not published (Links::is_live_setting_url,
 * #2688), so a sign missing from `bySign` gets no link. With no pattern set, the
 * Approfondimenti table's rule for that body and sign — the full chart's own link.
 */
export function readingUrl(body: Body, sign: SignKey, config: AscendantConfig,
  rules: readonly LinkRule[]): string | null {
  const target = config.readings?.[body];
  if (target && !target.useTable) {
    const url = target.bySign?.[sign];
    return typeof url === 'string' && url.trim() && isSafeUrl(url) ? url.trim() : null;
  }
  // the link table knows the Descendant as 'dc' (Links::PLANETS)
  const links = resolvePlacement(rules, body === 'dsc' ? 'dc' : body, sign, 0);
  return links.sign && isSafeUrl(links.sign.url) ? links.sign.url : null;
}

function renderNext(config: AscendantConfig, birth: BirthData, place: SelectedPlace | null): HTMLElement | null {
  const next = config.next ?? {};
  const items = (next.items ?? []).filter((i) => i && typeof i.text === 'string' && i.text.trim()
    && typeof i.url === 'string' && isSafeUrl(i.url));
  const heading = (next.heading ?? '').trim();
  const text = (next.text ?? '').trim();
  if (!items.length && !heading && !text) return null;

  const nav = document.createElement('nav');
  nav.className = 'amata-tn-asc__next';
  nav.setAttribute('aria-label', 'Passi successivi');
  if (heading) {
    const h = document.createElement('p');
    h.className = 'amata-tn-asc__next-heading';
    h.textContent = heading;
    nav.appendChild(h);
  }
  if (text) {
    const p = document.createElement('p');
    p.className = 'amata-tn-asc__next-text';
    p.textContent = text;
    nav.appendChild(p);
  }
  if (items.length) {
    const actions = document.createElement('div');
    actions.className = 'amata-tn-asc__next-actions';
    for (const item of items) {
      const a = document.createElement('a');
      a.className = item.primary ? 'amata-tn__cta-button amata-tn-asc__next-primary' : 'amata-tn-asc__next-link';
      a.href = item.url.trim();
      a.textContent = item.text.trim();
      if (item.prefill && place && !birth.timeUnknown && sameOrigin(a.href)) {
        // the visitor asked for the full chart: hand the birth over, in this tab only
        const picked = place;
        a.setAttribute('data-prefill', '1');
        a.addEventListener('click', (e) => {
          // a new tab or window never reads the hand-off: write it only when THIS tab will
          if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          writeHandoff(birth, picked);
        });
      }
      actions.appendChild(a);
    }
    nav.appendChild(actions);
  }
  return nav;
}

function sameOrigin(href: string): boolean {
  try {
    return new URL(href, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

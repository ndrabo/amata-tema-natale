import { calculateChart, calculateTransits, localDateString } from '../calc/engine';
import { formatUtcOffset } from '../calc/timezone';
import type { BirthData, Chart, HouseSystem, TransitSet } from '../calc/types';
import { mountChartWheel } from './ChartWheel';
import { renderTransitsTable } from './TransitsTable';
import { renderPositionsTable } from './PositionsTable';
import { renderAspectsTable } from './AspectsTable';
import { renderFixedStarAspectsTable } from './FixedStarAspectsTable';
import { renderDistributionChart } from './DistributionChart';
import { renderDeepDive } from './DeepDive';
import { readRules, isSafeUrl, type LinkRule } from '../data/links';
import { readStarArticles } from '../data/conjunctions';
import { BirthForm, type BirthFormDefaults } from './BirthForm';
import type { SelectedPlace } from './PlaceAutocomplete';
import { overlapSwitchLabel, switchOccurrence } from '../calc/clock-change';
import { scrollFrame } from './scroll-hint';
import { mountPrint, disposePrint } from './Print';

export interface CtaConfig {
  heading: string;
  text: string;
  url: string;
  isExternal: boolean;
  nofollow: boolean;
}

export interface WidgetConfig {
  houseSystem: HouseSystem;
  allowHouseSwitch: boolean;
  cta: CtaConfig | null;
  /** Approfondimenti rules; empty disables the feature entirely. */
  links?: readonly LinkRule[];
  showDeepDive?: boolean;
}

/* 0.6.0 (owner, 2026-11-20): remembering the birth for the next visit is OPT-IN. 0.4-0.5.x
 * saved it under the v1 key without asking; that entry is deleted on every load (main.ts,
 * purgeLegacyBirth) and never read. Only a visitor who ticks "Ricorda i miei dati su questo
 * dispositivo" gets an entry, under v2; unticking deletes it at once. */
export const LEGACY_STORAGE_KEY = 'amata-tn:last-birth-v1';
export const STORAGE_KEY = 'amata-tn:last-birth-v2';
/* Amata's copy, Part B (editor, 2026-11-20): "in questo browser" — localStorage is per
 * browser, not per device. The second hint line is true because unticking DELETES the entry. */
export const REMEMBER_LABEL = 'Ricorda i miei dati in questo browser';
export const REMEMBER_HINT = ['Restano solo in questo browser: non vengono inviati a nessuno.', 'Togli la spunta per cancellarli.'];

/** Delete the entry 0.4-0.5.x stored without consent. Safe to call on every load. */
export function purgeLegacyBirth(): void {
  try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* storage blocked */ }
}

/** Delete the visitor's opted-in entry (they unticked the box). */
export function forgetBirth(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage blocked */ }
}

export function mountChartApp(root: HTMLElement, config: WidgetConfig): void {
  root.classList.add('amata-tn');
  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'amata-tn__shell';
  root.appendChild(shell);

  const formSection = document.createElement('section');
  formSection.className = 'amata-tn__form-section';
  formSection.id = `${root.id || 'amata-tn'}-form`;
  shell.appendChild(formSection);

  const chartSection = document.createElement('section');
  chartSection.className = 'amata-tn__chart-section';
  chartSection.setAttribute('hidden', '');
  shell.appendChild(chartSection);

  const defaults = loadDefaults(config);
  // 0.8.5 (print): "Non conosco l'ora esatta" computes at noon and leaves no mark on the birth; the
  // printout needs to know, to say so and to leave out what depends on the hour. Read at submit.
  let timeUnknown = false;
  const show = (birth: BirthData): void => computeAndRender({ section: chartSection, formSection, birth, config, show, timeUnknown });
  const form: BirthForm = new BirthForm({
    defaults,
    houseSystem: config.houseSystem,
    allowHouseSwitch: config.allowHouseSwitch,
    remember: {
      label: REMEMBER_LABEL,
      hint: REMEMBER_HINT,
      checked: defaults?.remembered === true,
      onChange: (on) => { if (!on) forgetBirth(); },
    },
    onSubmit: (birth, place) => {
      timeUnknown = form.element.querySelector<HTMLInputElement>('.amata-tn-form__unknown-time input')?.checked === true;
      // saved only with the visitor's tick; without it, nothing is left behind
      if (form.remember && !birth.timeUnknown) persistBirth(birth, place);
      else if (!form.remember) forgetBirth();
      show(birth);
    },
  });
  formSection.appendChild(form.element);
}

interface RenderContext {
  section: HTMLElement;
  formSection: HTMLElement;
  birth: BirthData;
  config: WidgetConfig;
  /** recompute and redraw for another birth (the doubled-hour switch, #2485) */
  show: (birth: BirthData) => void;
  /** 0.8.5: the visitor ticked "Non conosco l'ora esatta" (the chart is at noon) — for the printout only */
  timeUnknown?: boolean;
}

/** Smooth scrolling, unless the visitor asked the system for less motion. */
export function scrollBehaviour(): ScrollBehavior {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  } catch {
    return 'auto';
  }
}

/** 0.6.0 (#2563): once a result is on screen the birth form steps aside — the result
 * moves up to where the visitor is looking — and "Modifica i dati" brings it back.
 * Focus goes to the result's heading, so a keyboard or screen-reader visitor is not
 * left on a button that just disappeared. */
export function showResultHideForm(formSection: HTMLElement, section: HTMLElement, heading: HTMLElement | null): void {
  formSection.setAttribute('hidden', '');
  section.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });
  if (heading) {
    heading.setAttribute('tabindex', '-1');
    try { heading.focus({ preventScroll: true }); } catch { heading.focus(); }
  }
}

/** "✎ Modifica i dati": the form back in view, its first field focused. */
export function modifyButton(formSection: HTMLElement): HTMLButtonElement {
  const modify = document.createElement('button');
  modify.type = 'button';
  modify.className = 'amata-tn__modify-link';
  modify.textContent = '✎ Modifica i dati';
  modify.addEventListener('click', () => {
    formSection.removeAttribute('hidden');
    formSection.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });
    const first = formSection.querySelector<HTMLElement>('input:not([disabled]),select');
    if (first) {
      try { first.focus({ preventScroll: true }); } catch { first.focus(); }
    }
  });
  return modify;
}

/** The notice for a doubled hour, with the one-click switch to the other moment
 * (0.6.0, #2485). */
export function overlapNotice(birth: BirthData, show: (b: BirthData) => void): HTMLElement | null {
  if (!birth.overlap || !birth.timeNote) return null;
  const note = document.createElement('div');
  note.className = 'amata-tn__notice amata-tn__notice--overlap';
  note.setAttribute('role', 'note');
  const text = document.createElement('p');
  text.className = 'amata-tn__notice-text';
  text.textContent = birth.timeNote;
  note.appendChild(text);
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'amata-tn__notice-action';
  action.textContent = overlapSwitchLabel(birth.overlap);
  action.addEventListener('click', () => show(switchOccurrence(birth)));
  note.appendChild(action);
  return note;
}

function computeAndRender(ctx: RenderContext): void {
  const { section, birth } = ctx;
  section.removeAttribute('hidden');
  section.innerHTML = '';
  disposePrint(); // 0.8.5: the previous chart's print copy never outlives its result

  const status = document.createElement('div');
  status.className = 'amata-tn__status';
  status.setAttribute('role', 'status');
  status.textContent = 'Calcolo in corso…';
  section.appendChild(status);

  // Scroll the chart area into view
  section.scrollIntoView({ behavior: scrollBehaviour(), block: 'start' });

  // 0.7.0: the asteroids are part of the full chart (always in the tables); the transits
  // open on the visitor's current moment. A transit failure never costs the natal chart.
  calculateChart(birth, { asteroids: true })
    .then(async (chart) => {
      let transits: TransitSet | null = null;
      try { transits = await calculateTransits(chart, { now: true }); } catch (e) { console.error('[amata-tn] transits failed:', e); }
      return { chart, transits };
    })
    .then(async (r) => { await waitForSymbols(); return r; })
    .then(({ chart, transits }) => {
      renderChart(ctx, chart, transits);
      showResultHideForm(ctx.formSection, section, section.querySelector<HTMLElement>('.amata-tn__title'));
    })
    .catch((err) => {
      console.error('[amata-tn] calculation failed:', err);
      section.innerHTML = '';
      const error = document.createElement('div');
      error.className = 'amata-tn__error';
      error.textContent = `Errore nel calcolo del tema natale: ${err instanceof Error ? err.message : String(err)}`;
      section.appendChild(error);
    });
}

/** 0.7.0 round 2: the chart's own symbol fonts (Amata TN Symbols; Noto Sans Symbols 2 for the Sun),
 * awaited briefly before the wheel is drawn, so it appears in its real glyphs at once. A slow or
 * failed download never holds the chart: after `ms` it draws anyway (font-display: swap does the rest). */
export function waitForSymbols(ms = 2500): Promise<void> {
  const fonts = (document as unknown as { fonts?: { load?: (font: string, text: string) => Promise<unknown> } }).fonts;
  if (!fonts || typeof fonts.load !== 'function') return Promise.resolve();
  const ch = (...codes: number[]): string => String.fromCharCode(...codes);
  const loads = [
    fonts.load('400 34px "Amata TN Symbols"', ch(0x2640, 0x2297)),
    fonts.load('600 34px "Amata TN Symbols"', ch(0x263d)),
    fonts.load('400 34px "Noto Sans Symbols 2"', ch(0x2609)),
  ].map((p) => p.then(() => undefined, () => undefined));
  return Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((r) => setTimeout(r, ms))]);
}

function renderChart(ctx: RenderContext, chart: Chart, firstTransits: TransitSet | null = null): void {
  const { section, config } = ctx;
  section.innerHTML = '';

  const header = document.createElement('header');
  header.className = 'amata-tn__header';

  const headerInner = document.createElement('div');
  headerInner.className = 'amata-tn__header-inner';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'amata-tn__title-wrap';
  const title = document.createElement('h2');
  title.className = 'amata-tn__title';
  title.textContent = 'Il tuo tema natale';
  const subtitle = document.createElement('p');
  subtitle.className = 'amata-tn__subtitle';
  subtitle.textContent = formatBirth(chart);
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);
  headerInner.appendChild(titleWrap);

  headerInner.appendChild(modifyButton(ctx.formSection));
  header.appendChild(headerInner);
  const printNotices: string[] = [];

  const badge = document.createElement('span');
  badge.className = `amata-tn__badge amata-tn__badge--${chart.isDayBirth ? 'day' : 'night'}`;
  badge.textContent = chart.isDayBirth ? '☀ Tema diurno' : '☾ Tema notturno';
  header.appendChild(badge);

  // 0.5.1: say it when the chart rests on a choice the visitor did not make —
  // an hour that happened twice (QA F10) or a house system that cannot be
  // computed this close to the pole (F6). Never a silent substitution.
  const notices: string[] = [];
  const overlap = overlapNotice(chart.birth, ctx.show);
  if (overlap) header.appendChild(overlap);
  else if (chart.birth.timeNote) notices.push(chart.birth.timeNote);
  if (chart.birth.timeNote) printNotices.push(chart.birth.timeNote);
  if (chart.housesFellBack) {
    const system = chart.birth.houseSystem === 'koch' ? 'Koch' : 'Placidus';
    notices.push(
      `A questa latitudine (oltre i circoli polari) il sistema ${system} non è calcolabile: `
      + 'le case qui sotto sono calcolate con il sistema Porfirio. '
      + 'Per un\'alternativa scegli il sistema Uguali o Segno intero nei dati di nascita.',
    );
  }
  for (const text of notices) {
    if (!printNotices.includes(text)) printNotices.push(text);
    const note = document.createElement('p');
    note.className = 'amata-tn__notice';
    note.setAttribute('role', 'note');
    note.textContent = text;
    header.appendChild(note);
  }

  section.appendChild(header);

  // 0.8.5: "Stampa o salva in PDF" — under the header and after the last section (Print.ts)
  const view: WheelView = { transitsOn: true, asteroidsOn: false, transits: firstTransits };
  const print = mountPrint({
    chart,
    rules: config.links && config.links.length ? config.links : readRules(),
    wheel: () => wheelOptions(view),
    birthLine: formatBirth(chart),
    transitNote: (t) => transitNote(t, chart),
    timeUnknown: ctx.timeUnknown === true,
    notices: printNotices,
  });
  header.appendChild(print.topBar);

  // 0.7.0: what the wheel shows — transits (on, today) and asteroids (off) — above it
  const controls = wheelControls(chart, view);
  section.appendChild(controls.element);

  const wheelWrap = document.createElement('div');
  wheelWrap.className = 'amata-tn__wheel-wrap';
  // in the page first, so the wheel can be sized for the width it is drawn at (0.5.3)
  section.appendChild(wheelWrap);
  const wheel = mountChartWheel(wheelWrap, chart, wheelOptions(view));

  section.appendChild(renderDistributionChart(chart));

  const rules = config.links && config.links.length ? config.links : readRules();

  const positionsWrap = document.createElement('div');
  positionsWrap.className = 'amata-tn__positions-wrap';
  positionsWrap.appendChild(scrollFrame(renderPositionsTable(chart, rules), 'Tabella delle posizioni, scorrevole di lato'));
  section.appendChild(positionsWrap);

  // 0.7.0: the transits as a list, right after the natal positions
  const transitsSlot = document.createElement('div');
  transitsSlot.className = 'amata-tn__transits-wrap';
  section.appendChild(transitsSlot);
  const refresh = (): void => {
    wheel.update(wheelOptions(view));
    controls.sync();
    transitsSlot.innerHTML = '';
    if (view.transitsOn && view.transits) transitsSlot.appendChild(renderTransitsTable(view.transits, transitNote(view.transits, chart)));
    transitsSlot.hidden = !(view.transitsOn && view.transits);
    print.refresh();
  };
  controls.onChange(refresh);
  refresh();

  section.appendChild(renderAspectsTable(chart));
  section.appendChild(renderFixedStarAspectsTable(chart, readStarArticles()));

  if (config.showDeepDive !== false) {
    // 0.8.9: with no birth time the angles are not real, so no angle conjunction readings
    const deepDive = renderDeepDive(chart, rules, { timeUnknown: ctx.timeUnknown === true });
    if (deepDive) section.appendChild(deepDive);
  }

  // data-config is not only ours: any element carrying data-amata-birth-chart is
  // mounted, and kses keeps data-* attributes (and a javascript: inside them) in an
  // Author's post. esc_url() in PHP covers only the real widget, so re-check here.
  if (config.cta && typeof config.cta.url === 'string' && isSafeUrl(config.cta.url)) {
    section.appendChild(renderCta(config.cta));
  }

  section.appendChild(print.bottomBar);
}

/* ------------------------------------------------------------------------- */
/* 0.7.0 — wheel controls: transits (switch + day) and asteroids (switch)      */
/* ------------------------------------------------------------------------- */

interface WheelView {
  transitsOn: boolean;
  asteroidsOn: boolean;
  transits: TransitSet | null;
}

function wheelOptions(v: WheelView): { transits: TransitSet | null; asteroids: boolean } {
  return { transits: v.transitsOn ? v.transits : null, asteroids: v.asteroidsOn };
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** "Transiti di oggi, 23/11/2026 alle 18:42 (ora del tuo dispositivo)." /
 * "Transiti del 12/03/2027 alle 12:00, ora di Korçë." */
export function transitNote(t: TransitSet, chart: Chart): string {
  const [y, m, d] = t.date.split('-');
  if (t.now) {
    const at = new Date(t.at);
    return `Transiti di oggi, ${d}/${m}/${y} alle ${pad(at.getHours())}:${pad(at.getMinutes())} (ora del tuo dispositivo).`;
  }
  const place = (chart.birth.placeName ?? '').split(',')[0]!.trim();
  return chart.birth.tz && place
    ? `Transiti del ${d}/${m}/${y} alle 12:00, ora di ${place}.`
    : `Transiti del ${d}/${m}/${y} alle 12:00 (UTC${formatUtcOffset(chart.birth.tzOffset)}).`;
}

let controlSerial = 0;

/** round 4: the message beside "Transiti del giorno" for a day that cannot be used */
export const DATE_ERROR = 'Data non valida: inserisci una data tra il 1900 e il 2099.';

/** A switch: a real checkbox with role="switch", its label beside it. */
function switchControl(id: string, label: string, checked: boolean, cls: string): { root: HTMLElement; input: HTMLInputElement } {
  const root = document.createElement('label');
  root.className = `amata-tn__switch ${cls}`;
  root.htmlFor = id;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = id;
  input.setAttribute('role', 'switch');
  input.checked = checked;
  input.className = 'amata-tn__switch-input';
  const track = document.createElement('span');
  track.className = 'amata-tn__switch-track';
  track.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'amata-tn__switch-label';
  text.textContent = label;
  root.appendChild(input);
  root.appendChild(track);
  root.appendChild(text);
  return { root, input };
}

function wheelControls(chart: Chart, view: WheelView): { element: HTMLElement; onChange: (fn: () => void) => void; sync: () => void } {
  const n = ++controlSerial;
  const box = document.createElement('div');
  box.className = 'amata-tn__wheel-controls';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Cosa mostrare sulla ruota');

  const transits = switchControl(`amata-tn-transits-${n}`, 'Mostra transiti', view.transitsOn, 'amata-tn__switch--transits');
  const asteroids = switchControl(`amata-tn-asteroids-${n}`, 'Mostra asteroidi', view.asteroidsOn, 'amata-tn__switch--asteroids');

  const dateWrap = document.createElement('div');
  dateWrap.className = 'amata-tn__transit-date';
  const dateLabel = document.createElement('label');
  dateLabel.htmlFor = `amata-tn-transit-date-${n}`;
  dateLabel.textContent = 'Transiti del giorno';
  const date = document.createElement('input');
  date.type = 'date';
  date.id = `amata-tn-transit-date-${n}`;
  date.className = 'amata-tn__transit-date-input';
  date.min = '1900-01-01';
  date.max = '2099-12-31';
  date.value = view.transits ? view.transits.date : localDateString(Date.now());
  // round 4 (QA LOW-1): a wrong day is said, beside the field, never silently ignored
  const dateMsg = document.createElement('p');
  dateMsg.className = 'amata-tn__transit-date-msg';
  dateMsg.id = `amata-tn-transit-date-msg-${n}`;
  dateMsg.setAttribute('role', 'alert');
  dateMsg.hidden = true;
  dateWrap.appendChild(dateLabel);
  dateWrap.appendChild(date);
  dateWrap.appendChild(dateMsg);

  const note = document.createElement('p');
  note.className = 'amata-tn__transit-note';
  note.setAttribute('aria-live', 'polite');

  box.appendChild(transits.root);
  box.appendChild(dateWrap);
  box.appendChild(asteroids.root);
  box.appendChild(note);

  let listener: () => void = () => undefined;
  let pending = 0;
  transits.input.addEventListener('change', () => { view.transitsOn = transits.input.checked; listener(); });
  asteroids.input.addEventListener('change', () => { view.asteroidsOn = asteroids.input.checked; listener(); });
  const showDateError = (on: boolean): void => {
    dateMsg.hidden = !on;
    dateMsg.textContent = on ? DATE_ERROR : '';
    if (on) { date.setAttribute('aria-invalid', 'true'); date.setAttribute('aria-describedby', dateMsg.id); }
    else { date.removeAttribute('aria-invalid'); date.removeAttribute('aria-describedby'); }
  };
  date.addEventListener('change', () => {
    const v = date.value;
    const cleared = v === '' && !date.validity.badInput;
    if (!cleared && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < date.min || v > date.max)) {
      // a day that does not exist or is outside 1900-2099: say so; the ring stays on the last valid day,
      // and the message says the typed one was not used
      showDateError(true);
      return;
    }
    showDateError(false);
    const ticket = ++pending;
    // round 4: a CLEARED field goes back to the visitor's current moment (and shows today again);
    // today = the current moment, as on opening; any other day = noon at the chart's place
    const today = localDateString(Date.now());
    if (cleared) date.value = today;
    const when = cleared || v === today ? { now: true as const } : { date: v };
    calculateTransits(chart, when)
      .then((t) => {
        if (ticket !== pending) return; // a later pick already won
        view.transits = t;
        listener();
      })
      .catch((e) => console.error('[amata-tn] transits failed:', e));
  });

  const sync = (): void => {
    // round 4 (QA LOW-2): with the ring off the day cannot be picked (greyed, out of the tab order)
    date.disabled = !view.transitsOn;
    dateWrap.classList.toggle('amata-tn__transit-date--off', !view.transitsOn);
    note.hidden = !(view.transitsOn && view.transits);
    note.textContent = view.transitsOn && view.transits ? transitNote(view.transits, chart) : '';
  };
  sync();
  return { element: box, onChange: (fn) => { listener = fn; }, sync };
}

function renderCta(cta: CtaConfig): HTMLElement {
  const wrap = document.createElement('aside');
  wrap.className = 'amata-tn__cta';

  if (cta.heading) {
    const h = document.createElement('p');
    h.className = 'amata-tn__cta-heading';
    h.textContent = cta.heading;
    wrap.appendChild(h);
  }

  const a = document.createElement('a');
  a.className = 'amata-tn__cta-button';
  a.href = cta.url;
  a.textContent = cta.text;
  if (cta.isExternal) a.target = '_blank';
  if (cta.nofollow || cta.isExternal) a.rel = (a.rel ? a.rel + ' ' : '') + 'nofollow noopener';
  wrap.appendChild(a);

  return wrap;
}

export function formatBirth(chart: { birth: BirthData }): string {
  const b = chart.birth;
  const date = `${pad2(b.day)}.${pad2(b.month)}.${b.year}`;
  const time = `${pad2(b.hour)}:${pad2(b.minute)}`;
  const place = b.placeName ?? `${b.lat.toFixed(2)}°, ${b.lng.toFixed(2)}°`;
  return `${date}, ${time} (UTC${formatUtcOffset(b.tzOffset)}) — ${place}`;
}

const pad2 = (n: number): string => n.toString().padStart(2, '0');

// --- localStorage persistence ---

interface StoredBirth {
  year: number; month: number; day: number;
  hour: number; minute: number;
  lat: number; lng: number; tz: string;
  placeName?: string; placeRegion?: string; placeCountry?: string;
  houseSystem?: HouseSystem;
}

export function persistBirth(b: BirthData, place: SelectedPlace): void {
  try {
    const stored: StoredBirth = {
      year: b.year, month: b.month, day: b.day,
      hour: b.hour, minute: b.minute,
      lat: place.lat, lng: place.lng, tz: place.tz,
      placeName: place.name,
      placeRegion: place.region,
      placeCountry: place.country,
      houseSystem: b.houseSystem,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // localStorage might be disabled; silently ignore
  }
}

function defaultsFrom(stored: StoredBirth, config: Pick<WidgetConfig, 'houseSystem'>): BirthFormDefaults {
  const place: SelectedPlace | undefined = stored.placeName
    ? { name: stored.placeName, lat: stored.lat, lng: stored.lng, tz: stored.tz, region: stored.placeRegion, country: stored.placeCountry }
    : undefined;
  return {
    date: { day: stored.day, month: stored.month, year: stored.year },
    time: { hour: stored.hour, minute: stored.minute },
    place,
    houseSystem: stored.houseSystem ?? config.houseSystem,
  };
}

// --- hand-off from the ascendant result (0.6.0) ---

/** The ascendant result's "Calcola il tuo tema natale completo" carries the birth to
 * the full chart through the TAB's sessionStorage: it never leaves the browser, it
 * lives only in that tab, the full chart reads it once and deletes it at once, and a
 * hand-off older than HANDOFF_MAX_AGE_MS is thrown away unread. Written only when the
 * visitor clicks that link. */
export const HANDOFF_KEY = 'amata-tn:handoff-v1';
export const HANDOFF_MAX_AGE_MS = 30 * 60 * 1000;

export function writeHandoff(b: BirthData, place: SelectedPlace): void {
  try {
    const birth: StoredBirth = {
      year: b.year, month: b.month, day: b.day, hour: b.hour, minute: b.minute,
      lat: place.lat, lng: place.lng, tz: place.tz,
      placeName: place.name, placeRegion: place.region, placeCountry: place.country,
    };
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ at: Date.now(), birth }));
  } catch {
    // storage blocked: the full chart simply opens with an empty form
  }
}

/** Read the hand-off once (and delete it); null when absent, stale or malformed. */
export function takeHandoff(now: number = Date.now()): StoredBirth | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(HANDOFF_KEY);
    if (raw !== null) sessionStorage.removeItem(HANDOFF_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as { at?: unknown; birth?: unknown };
  if (typeof o.at !== 'number' || !Number.isFinite(o.at)) return null;
  if (now - o.at > HANDOFF_MAX_AGE_MS || o.at - now > 60_000) return null;
  return parseStoredBirth(JSON.stringify(o.birth ?? null));
}

export function loadDefaults(config: Pick<WidgetConfig, 'houseSystem'>): BirthFormDefaults | undefined {
  const handed = takeHandoff();
  if (handed) {
    // the box must say what is stored: an earlier opt-in stays ticked (the hand-off then replaces it on submit)
    let kept = false;
    try { kept = parseStoredBirth(localStorage.getItem(STORAGE_KEY) ?? '') !== null; } catch { /* storage blocked */ }
    return { ...defaultsFrom(handed, config), remembered: kept };
  }
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return undefined; // storage blocked
  }
  if (!raw) return undefined;
  const stored = parseStoredBirth(raw);
  if (stored) return { ...defaultsFrom(stored, config), remembered: true };
  // 0.5.1 (QA F11): a saved chart with the wrong shape (another version,
  // a browser extension, a hand edit) used to throw inside the form and blank the
  // whole widget until the visitor cleared site data. Discard it instead.
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage blocked */ }
  return undefined;
}

const HOUSE_SYSTEMS: readonly HouseSystem[] = ['placidus', 'koch', 'equal', 'whole_sign', 'campanus', 'regiomontanus'];

/** The saved chart, or null when anything in it is missing, of the wrong type or
 * out of range. Exported for the test suite. */
export function parseStoredBirth(raw: string): StoredBirth | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const int = (k: string, min: number, max: number): boolean =>
    typeof o[k] === 'number' && Number.isInteger(o[k]) && (o[k] as number) >= min && (o[k] as number) <= max;
  const num = (k: string, min: number, max: number): boolean =>
    typeof o[k] === 'number' && Number.isFinite(o[k]) && (o[k] as number) >= min && (o[k] as number) <= max;
  const optStr = (k: string): boolean => o[k] === undefined || (typeof o[k] === 'string' && (o[k] as string).length <= 200);
  if (!int('year', 1900, 2099) || !int('month', 1, 12) || !int('day', 1, 31)) return null;
  if (!int('hour', 0, 23) || !int('minute', 0, 59)) return null;
  if (!num('lat', -90, 90) || !num('lng', -180, 180)) return null;
  if (typeof o.tz !== 'string' || !o.tz) return null;
  try { new Intl.DateTimeFormat('en-US', { timeZone: o.tz }); } catch { return null; }
  if (!optStr('placeName') || !optStr('placeRegion') || !optStr('placeCountry')) return null;
  if (o.houseSystem !== undefined && !HOUSE_SYSTEMS.includes(o.houseSystem as HouseSystem)) return null;
  return o as unknown as StoredBirth;
}

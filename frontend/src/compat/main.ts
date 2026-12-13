/**
 * Compatibilità di coppia — the plugin build (Tema Natale 0.8.0, widget `amata_compatibility`).
 *
 * Mounts on every `[data-amata-compatibility]` root the widget prints. The form and the
 * place search are Amata's own (BirthForm + PlaceAutocomplete, the live calculator's); every
 * position comes from her engine (../calc/engine) through ./synastry. The engine, the
 * ephemeris, the city list and the fonts are the SAME files at the SAME addresses as the
 * birth-chart and ascendant calculators, so a visitor who used one of them downloads nothing
 * twice.
 *
 * Privacy (owner, 2026-12-04): birth data never leaves the browser. Nothing is stored, nothing
 * goes into the address bar, the shared text carries the two first names and signs only.
 * The optional newsletter box (off unless the widget switch is on AND the server holds a Brevo
 * key) sends the visitor's email and the two SUN SIGNS, nothing else.
 *
 * Every text from testi.json, regole.json and the widget config reaches the page through
 * textContent / attributes set from JS, never as HTML.
 */
import '@fontsource/noto-sans-symbols-2/symbols.css';
import '../theme/styles.css';
import './compat.css';

import { BirthForm } from '../ui/BirthForm';
import { getEngine } from '../calc/engine';
import { overlapSwitchLabel, switchOccurrence } from '../calc/clock-change';
import { bodyMeta } from '../data/planets';
import { aspectMeta } from '../data/aspects';
import { textGlyph } from '../data/format';
import { loadCities } from '../data/cities';
import { nameSafe, readingSafe } from './emoji';
import { installEphemerisProgress, onEphemerisProgress, ephemerisProgress, markEphemerisDone, mbIt } from './progress';
import type { BirthData } from '../calc/types';
import {
  computePerson, synastryAspects, signDistance, signIndex, sunIngress, fmtLon, fmtOrb,
  SIGNS, type PersonChart, type Rules, type SynAspect, type SynBody,
} from './synastry';
import { coupleScore, normaliseScoreRules, pairKey, SCORE_GROUPS, type CoupleScore, type ScoreGroup } from './score';

// ------------------------------------------------------------------ config
export interface CompatConfig {
  textsUrl: string;
  rulesUrl: string;
  consultUrl: string;
  consultText: string;
  shareUrl: string;
  /** "Sinastria di coppia" article (January): empty = the link is not shown */
  sinastriaUrl: string;
  /** "codice sorgente" (AGPL option, the owner's decision 39): empty = not shown */
  sourceUrl: string;
  privacyUrl: string;
  /** null = the newsletter box does not exist on the page */
  newsletter: null | { endpoint: string };
}

const DEFAULTS: CompatConfig = {
  textsUrl: '',
  rulesUrl: '',
  consultUrl: '',
  consultText: 'Prenota un consulto con Amata', // 0.8.2: owner, decision 48
  shareUrl: '',
  sinastriaUrl: '',
  sourceUrl: '',
  privacyUrl: '',
  newsletter: null,
};

/** A link target the page may use: http(s) only, absolute or same-origin relative.
 * `//host` and `javascript:` are refused. */
export function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v || v.startsWith('//') || v.startsWith('\\')) return '';
  try {
    const u = new URL(v, location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

/** A URL this script may FETCH or POST to: same origin only. */
export function sameOriginUrl(raw: unknown): string {
  const v = safeHttpUrl(raw);
  if (!v) return '';
  return new URL(v).origin === location.origin ? v : '';
}

function str(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

export function parseConfig(root: HTMLElement): CompatConfig {
  let p: Record<string, unknown> = {};
  try {
    const raw = root.getAttribute('data-config');
    const j = raw ? JSON.parse(raw) as unknown : null;
    if (j && typeof j === 'object' && !Array.isArray(j)) p = j as Record<string, unknown>;
  } catch (err) {
    console.warn('[amata-cc] invalid data-config, using defaults', err);
  }
  const nl = p.newsletter as Record<string, unknown> | null | undefined;
  const endpoint = nl && typeof nl === 'object' ? sameOriginUrl(nl.endpoint) : '';
  return {
    textsUrl: sameOriginUrl(p.textsUrl),
    rulesUrl: sameOriginUrl(p.rulesUrl),
    consultUrl: safeHttpUrl(p.consultUrl),
    consultText: str(p.consultText, DEFAULTS.consultText),
    shareUrl: safeHttpUrl(p.shareUrl),
    sinastriaUrl: safeHttpUrl(p.sinastriaUrl),
    sourceUrl: safeHttpUrl(p.sourceUrl),
    privacyUrl: safeHttpUrl(p.privacyUrl),
    newsletter: endpoint ? { endpoint } : null,
  };
}

// ------------------------------------------------------------------ texts
interface Texts {
  stato: string;
  /** 0.8.6: status per section ("DEFINITIVO" = Amata approved it, no BOZZA tag); a section not listed follows `stato` */
  stati: Record<string, string>;
  segni: { relazioni: Record<string, string>; elementi: Record<string, string>; coppie: Record<string, string>;
    /** 0.8.6: the one line above the Sun-sign reading (Amata, question 4) */
    introduzione: string };
  aspetti: { temi: Record<string, string>; toni: Record<string, string>; letture: Record<string, string> };
  /** 0.8.4: the couple score's words (every one optional: a missing text hides that line or uses the built-in) */
  punteggio: {
    titolo: string; spiegazione: string; senzaOra: string; condividi: string;
    etichette: Record<string, string>; descrizioni: Record<string, string>; fasce: Record<string, string>;
  };
}

/** Built-in words for the score, used only where testi.json has none (or could not be read). */
const SCORE_FALLBACK = {
  titolo: 'Affinità di coppia',
  etichette: { attrazione: 'Attrazione', dialogo: 'Dialogo', stabilita: 'Stabilità' } as Record<ScoreGroup, string>,
  senzaOra: 'Senza l’ora di nascita il punteggio è meno preciso.',
  condividi: '{nome1} e {nome2}: {percentuale}% di affinità ({segno1} e {segno2}).',
};

// 0.8.2: emoji rules live in ./emoji (names: every emoji removed; her texts: BMP symbols marked, the rest dropped).
export { nameSafe, textSafe, readingSafe } from './emoji';

/** Keep only string values: a texts file is data, and nothing in it becomes markup or code. */
function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (typeof x === 'string' && !k.startsWith('_') && k !== '__proto__') out[k] = readingSafe(x);
  }
  return out;
}
export function normaliseTexts(j: unknown): Texts {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, any>;
  return {
    stato: typeof o.stato === 'string' ? o.stato : 'BOZZA',
    stati: strMap(o.stati),
    segni: {
      relazioni: strMap(o.segni?.relazioni), elementi: strMap(o.segni?.elementi), coppie: strMap(o.segni?.coppie),
      introduzione: strOne(o.segni?.introduzione),
    },
    aspetti: { temi: strMap(o.aspetti?.temi), toni: strMap(o.aspetti?.toni), letture: strMap(o.aspetti?.letture) },
    punteggio: {
      titolo: strOne(o.punteggio?.titolo), spiegazione: strOne(o.punteggio?.spiegazione),
      senzaOra: strOne(o.punteggio?.senzaOra), condividi: strOne(o.punteggio?.condividi),
      etichette: strMap(o.punteggio?.etichette), descrizioni: strMap(o.punteggio?.descrizioni), fasce: strMap(o.punteggio?.fasce),
    },
  };
}
function strOne(v: unknown): string {
  return typeof v === 'string' ? readingSafe(v).trim() : '';
}
function num(v: unknown, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 30 ? v : d;
}
export function normaliseRules(j: unknown): Rules {
  const o = (j && typeof j === 'object' ? j : {}) as Record<string, any>;
  const orb = o.orbite ?? {}, w = o.pesi ?? {}, f = o.fasce ?? {};
  return {
    orbite: {
      conjunction: num(orb.conjunction, 7), opposition: num(orb.opposition, 7),
      trine: num(orb.trine, 6), square: num(orb.square, 6), sextile: num(orb.sextile, 4),
    },
    bonusLuminari: num(o.bonusLuminari, 1),
    pesi: {
      sun: num(w.sun, 10), moon: num(w.moon, 10), venus: num(w.venus, 8),
      mars: num(w.mars, 8), asc: num(w.asc, 7), mercury: num(w.mercury, 8), // 0.8.6: Mercury 8 (Amata, question 2)
    },
    fasce: { moltoStretto: num(f.moltoStretto, 1), stretto: num(f.stretto, 3) },
    punteggio: normaliseScoreRules(o.punteggio),
  };
}

/** 0.8.6: "Come ordiniamo gli aspetti" names the weight tiers from regole.json, so a weight change (Mercury 5 -> 8,
 * Amata's question 2) can never leave the sentence wrong. 10/10/8/8/8/7 -> "Sole e Luna contano di più, poi Venere,
 * Marte e Mercurio, poi l’Ascendente". */
const WEIGHT_NAMES: Array<[SynBody, string]> = [
  ['sun', 'Sole'], ['moon', 'Luna'], ['venus', 'Venere'], ['mars', 'Marte'], ['mercury', 'Mercurio'], ['asc', 'l’Ascendente'],
];
export function weightOrder(pesi: Record<SynBody, number>): string {
  const and = (xs: string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
  const tiers = [...new Set(WEIGHT_NAMES.map(([b]) => pesi[b]))].sort((a, b) => b - a)
    .map((w) => WEIGHT_NAMES.filter(([b]) => pesi[b] === w).map(([, n]) => n));
  if (tiers.length === 1) return 'tutti i pianeti contano allo stesso modo';
  const first = tiers[0]!;
  return [`${and(first)} ${first.length > 1 ? 'contano' : 'conta'} di più`, ...tiers.slice(1).map((t) => `poi ${and(t)}`)].join(', ');
}

const ELEMENT_IT = { fire: 'fuoco', earth: 'terra', air: 'aria', water: 'acqua' } as const;
const MODALITY_IT = { cardinal: 'cardinale', fixed: 'fissa', mutable: 'mobile' } as const;

// ------------------------------------------------------------------ DOM helpers (textContent only)
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function linkEl(cls: string, text: string, href: string, newTab = false): HTMLAnchorElement {
  const a = el('a', cls, text);
  a.href = href;
  if (newTab) { a.target = '_blank'; a.rel = 'noopener'; }
  return a;
}

let uid = 0;

/** Let the browser paint (the busy state) before the next piece of heavy work (0.8.1, QA F6). */
function nextPaint(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

async function getJson(url: string): Promise<unknown> {
  if (!url) throw new Error('no url');
  const x = await fetch(url, { credentials: 'same-origin' });
  if (!x.ok) throw new Error(String(x.status));
  return x.json();
}

class CompatApp {
  /** null = testi.json could not be read: the calculator works, without the written readings (0.8.1, F3) */
  private texts: Texts | null = null;
  private rules!: Rules;
  private engineReady = false;
  private engineStarted = false;

  constructor(private root: HTMLElement, private cfg: CompatConfig) {}

  async mount(): Promise<void> {
    const root = this.root;
    root.classList.add('amata-tn', 'amata-cc');
    // 0.8.1 (QA F3): the texts and the rules are loaded INDEPENDENTLY and neither can stop the
    // calculator. A broken testi.json (one missing comma in a hand edit) only removes the readings; broken
    // or missing rules fall back to the built-in defaults, which equal the shipped regole.json.
    const [t, r] = await Promise.allSettled([getJson(this.cfg.textsUrl), getJson(this.cfg.rulesUrl)]);
    if (t.status === 'fulfilled') this.texts = normaliseTexts(t.value);
    else console.error('[amata-cc] testi.json not usable, readings off:', t.reason);
    if (r.status === 'rejected') console.error('[amata-cc] regole.json not usable, defaults used:', r.reason);
    this.rules = normaliseRules(r.status === 'fulfilled' ? r.value : {});
    root.querySelector('noscript')?.remove();
    this.build();
  }

  /** The BOZZA tag for a section still in draft. 0.8.6: per section ("segni", "aspetti", "introduzione",
   * "punteggio"): Amata's approved readings lose the tag while the score's words keep it. */
  private draftTag(section: string): HTMLElement | null {
    if (!this.texts) return null;
    const own = Object.prototype.hasOwnProperty.call(this.texts.stati, section) ? this.texts.stati[section] : undefined;
    if ((own ?? this.texts.stato) !== 'BOZZA') return null;
    const t = el('span', 'cc-draft', 'BOZZA');
    t.title = 'Testo provvisorio: sarà sostituito dal testo di Amata';
    return t;
  }

  private fill(tpl: string, vars: Record<string, string>): string {
    return tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
  }
  private aspectReading(x: SynAspect): string {
    if (!this.texts) return '';
    const key = pairKey(x.a, x.b);
    const t = this.texts.aspetti;
    return (t.letture[`${key}|${x.type}`] ?? `${t.temi[key] ?? ''} ${t.toni[x.type] ?? ''}`).trim();
  }
  /** A reading paragraph with its BOZZA tag, or null when there is no text at all (0.8.1, F3: never a
   * card that is only a BOZZA tag). */
  private readingEl(text: string, section: string, cls = 'cc-reading'): HTMLElement | null {
    if (!text.trim()) return null;
    const p = el('p', cls, text);
    const dt = this.draftTag(section);
    if (dt) p.prepend(dt, ' ');
    return p;
  }
  private signReading(i1: number, i2: number): string {
    if (!this.texts) return '';
    const s1 = SIGNS[i1]!, s2 = SIGNS[i2]!;
    const t = this.texts.segni;
    const names = [s1.nameIt.toLowerCase(), s2.nameIt.toLowerCase()].sort();
    const own = t.coppie[names.join('|')];
    if (own) return own;
    const e1 = ELEMENT_IT[s1.element], e2 = ELEMENT_IT[s2.element];
    const rel = t.relazioni[String(signDistance(i1, i2))] ?? '';
    const elem = t.elementi[[e1, e2].sort().join('|')] ?? '';
    const vars = { segno1: s1.nameIt, segno2: s2.nameIt, elemento1: e1, elemento2: e2, modalita: MODALITY_IT[s1.modality] };
    return `${this.fill(rel, vars)} ${this.fill(elem, vars)}`.trim();
  }
  private strengthLabel(x: SynAspect): string {
    if (x.uncertain) return 'possibile';
    if (x.orb <= this.rules.fasce.moltoStretto) return 'molto stretto';
    if (x.orb <= this.rules.fasce.stretto) return 'stretto';
    return 'ampio';
  }

  private build(): void {
    const root = this.root;
    const n0 = ++uid;
    const forms = el('div', 'cc-people');
    const slots: Array<{ data: BirthData | null; nameInput: HTMLInputElement; form: BirthForm }> = [];

    for (const n of [1, 2]) {
      const card = el('section', 'cc-person');
      const hid = `cc-${n0}-person-${n}`;
      card.setAttribute('aria-labelledby', hid);
      const h = el('h2', 'cc-person__title', n === 1 ? 'Prima persona' : 'Seconda persona');
      h.id = hid;
      card.appendChild(h);

      const nameWrap = el('label', 'cc-name');
      nameWrap.appendChild(el('span', 'cc-name__label', 'Nome (facoltativo)'));
      const nameInput = el('input', 'amata-tn-place__input cc-name__input');
      nameInput.type = 'text';
      nameInput.maxLength = 30;
      nameInput.autocomplete = 'off';
      nameInput.placeholder = n === 1 ? 'Es. Giulia' : 'Es. Marco';
      nameWrap.appendChild(nameInput);
      card.appendChild(nameWrap);

      const slot = { data: null as BirthData | null, nameInput, form: null as unknown as BirthForm };
      slot.form = new BirthForm({
        houseSystem: 'placidus',
        allowHouseSwitch: false,
        requireTime: true,
        allowNoTime: true,
        unknownTimeText: "Senza l'ora calcoliamo comunque Sole, Mercurio, Venere e Marte (a mezzogiorno). "
          + "L'Ascendente non si può calcolare, e della Luna conosciamo solo il tratto che percorre in quel giorno: "
          + 'gli aspetti con la Luna saranno indicati come possibili.',
        timeHint: "L'ora riportata sull'atto di nascita: al fuso e all'ora legale pensa il calcolatore.",
        placeHint: "Scegli la città dall'elenco.",
        submitLabel: 'Conferma',
        focusOnError: false, // two forms are submitted at once: the button handler focuses the first error
        onSubmit: (data) => { slot.data = data; },
      });
      card.appendChild(slot.form.element);
      const clearErr = (): void => { slot.form.clearError(); };
      slot.form.element.addEventListener('input', clearErr);
      slot.form.element.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('.amata-tn-place__option, .amata-tn-place__manual-toggle')) clearErr();
      });
      slot.form.element.addEventListener('keyup', (ev) => { if (ev.key === 'Enter') clearErr(); });
      forms.appendChild(card);
      slots.push(slot);
    }
    root.appendChild(forms);

    const actions = el('div', 'cc-calc');
    const calcBtn = el('button', 'cc-btn cc-btn--primary', 'Calcola la compatibilità');
    calcBtn.type = 'button';
    const status = el('p', 'cc-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const privacy = el('p', 'cc-privacy',
      'I dati di nascita restano nel tuo browser: il calcolo avviene qui, nulla viene salvato né inviato.');
    actions.append(calcBtn, status, privacy);
    root.appendChild(actions);

    const results = el('div', 'cc-results');
    results.hidden = true;
    results.setAttribute('tabindex', '-1');
    root.appendChild(results);

    if (this.cfg.sourceUrl) {
      const src = el('p', 'cc-source');
      src.appendChild(linkEl('cc-source__link', 'Codice sorgente del calcolatore', this.cfg.sourceUrl, true));
      root.appendChild(src);
    }

    // 0.8.1 (QA F5): at the FIRST touch anywhere in the tool, start the city list (3 MB, needed first:
    // the place field) and, once it is in, the ephemeris (12 MB). One after the other, so on a slow phone they do
    // not share the bandwidth and the city list is ready by the time the visitor reaches the place field.
    // Both are the same files at the same addresses as the birth-chart and ascendant calculators.
    const startEngine = (): void => {
      if (this.engineStarted) return;
      this.engineStarted = true;
      installEphemerisProgress();
      void getEngine().then(() => { this.engineReady = true; markEphemerisDone(); }, () => undefined);
    };
    const warm = (): void => {
      root.removeEventListener('focusin', warm);
      root.removeEventListener('pointerdown', warm);
      slots[0]!.form.preloadPlaces();
      void loadCities().catch(() => undefined).finally(startEngine);
    };
    root.addEventListener('focusin', warm);
    root.addEventListener('pointerdown', warm);

    const waitText = (): string => {
      const p = ephemerisProgress();
      if (p.done) return 'Preparo il calcolo…';
      if (p.loaded <= 0) return 'Preparo il calcolo: scarico i dati astronomici (circa 12 MB, una volta sola)…';
      if (p.loaded >= p.total) return 'Preparo il calcolo: dati scaricati, quasi pronto…';
      return `Preparo il calcolo: scaricati ${mbIt(p.loaded)} su ${mbIt(p.total)} di dati astronomici…`;
    };

    // One computation path for the button and for the doubled-hour switch (her form's 0.6.0
    // behaviour: a time that happened twice says which moment was used and offers the other).
    const compute = async (names: string[], births: BirthData[]): Promise<void> => {
      calcBtn.disabled = true;
      calcBtn.setAttribute('aria-busy', 'true');
      status.textContent = this.engineReady ? 'Calcolo in corso…' : waitText();
      let off: (() => void) | null = null;
      if (!this.engineReady) {
        startEngine();
        off = onEphemerisProgress(() => { status.textContent = waitText(); });
      }
      try {
        // 0.8.1 (QA F6): paint the busy state first, then compute, yielding between the two charts
        await nextPaint();
        const p1 = await computePerson(names[0]!, births[0]!);
        this.engineReady = true;
        off?.(); off = null;
        status.textContent = 'Calcolo in corso…';
        await nextPaint();
        const p2 = await computePerson(names[1]!, births[1]!);
        await nextPaint();
        const ingress = new Map<PersonChart, { before: number; after: number; time: string }>();
        for (const p of [p1, p2]) { const ing = await sunIngress(p); if (ing) ingress.set(p, ing); }
        await nextPaint();
        const onSwitch = (i: number): void => {
          const next = births.slice();
          next[i] = switchOccurrence(births[i]!);
          void compute(names, next);
        };
        this.renderResults(results, p1, p2, ingress, onSwitch);
        status.textContent = '';
        results.hidden = false;
        results.classList.remove('is-in');
        void results.offsetWidth; // restart the entrance
        results.classList.add('is-in');
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        results.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        results.focus({ preventScroll: true });
      } catch (err) {
        console.error('[amata-cc]', err);
        status.textContent = 'Il calcolo non è riuscito. Riprova tra qualche secondo.';
      } finally {
        off?.();
        calcBtn.disabled = false;
        calcBtn.removeAttribute('aria-busy');
      }
    };

    calcBtn.addEventListener('click', () => {
      for (const s of slots) s.data = null;
      for (const s of slots) s.form.element.requestSubmit();
      const missing = slots.map((s, i) => (s.data ? null : i + 1)).filter(Boolean);
      if (missing.length) {
        status.textContent = missing.length === 2
          ? 'Completa i dati di entrambe le persone.'
          : `Completa i dati della ${missing[0] === 1 ? 'prima' : 'seconda'} persona.`;
        // 0.8.1 (QA F1): take the visitor to the first wrong field (its error is tied to it)
        for (const s of slots) if (!s.data && s.form.focusFirstInvalid()) break;
        return;
      }
      // textSafe: an emoji typed in a name gets U+FE0E (second belt behind the removed emoji script, F4)
      // 0.8.2 (the reviewer's ruling on NEW-3 / N1): every emoji is removed from a name before it is shown or shared
      const names = slots.map((s, i) => nameSafe(s.nameInput.value) || `Persona ${i + 1}`);
      void compute(names, slots.map((s) => s.data!));
    });
  }

  private di(name: string): string {
    return /^Persona \d$/.test(name) ? `della ${name}` : `di ${name}`;
  }
  private bodyName(b: SynBody): string { return bodyMeta(b).nameIt; }
  private bodyGlyph(b: SynBody): string { return b === 'asc' ? 'AC' : textGlyph(bodyMeta(b).symbol); }

  private renderResults(box: HTMLElement, p1: PersonChart, p2: PersonChart,
    ingress: Map<PersonChart, { before: number; after: number; time: string }>,
    onSwitch: (i: number) => void): void {
    box.replaceChildren();
    const di = (n: string): string => this.di(n);
    const s1 = signIndex(p1.lon.sun!), s2 = signIndex(p2.lon.sun!);
    const sign1 = SIGNS[s1]!, sign2 = SIGNS[s2]!;

    // 0. The couple score (0.8.4, owner 2026-12-09): from the FULL set of contacts between the two charts
    const all = synastryAspects(p1, p2, this.rules);
    const score = coupleScore(all, this.rules.pesi, this.rules.punteggio, p1.timeUnknown || p2.timeUnknown);
    box.appendChild(this.scoreCard(score));

    // 1. Sign-level compatibility (the "compatibilità segni zodiacali" search)
    const top = el('section', 'cc-card cc-card--main cc-reveal');
    top.appendChild(el('p', 'cc-label', 'Compatibilità dei segni zodiacali'));
    const pair = el('h2', 'cc-signs');
    // U+FE0E after every glyph (textGlyph): WordPress's emoji script would otherwise swap the sign
    // glyphs and ♀ ♂ for images from WordPress.org, telling it the visitor's signs (0.6.1, security review LOW-3).
    const g1 = el('span', `cc-glyph cc-glyph--${sign1.element}`, textGlyph(sign1.symbol));
    const g2 = el('span', `cc-glyph cc-glyph--${sign2.element}`, textGlyph(sign2.symbol));
    g1.setAttribute('aria-hidden', 'true');
    g2.setAttribute('aria-hidden', 'true');
    const chip = (g: HTMLElement, name: string): HTMLElement => { const c = el('span', 'cc-chip'); c.append(g, el('span', '', name)); return c; };
    pair.append(chip(g1, sign1.nameIt), el('span', 'cc-amp', '&'), chip(g2, sign2.nameIt));
    top.appendChild(pair);
    top.appendChild(el('p', 'cc-who', `Sole ${di(p1.name)} in ${sign1.nameIt}, Sole ${di(p2.name)} in ${sign2.nameIt}.`));
    const sr = this.readingEl(this.signReading(s1, s2), 'segni');
    if (sr) {
      // 0.8.6 (Amata, question 4): one line saying the Sun signs are only the starting point
      const intro = this.readingEl(this.texts?.segni.introduzione ?? '', 'introduzione', 'cc-intro');
      if (intro) top.appendChild(intro);
      top.appendChild(sr);
    }
    if (!this.texts) {
      // 0.8.1 (QA F3): the readings file could not be read; say so plainly, keep everything else
      top.appendChild(el('p', 'cc-note cc-note--texts',
        'Le letture scritte non sono disponibili in questo momento: posizioni e aspetti qui sotto sono calcolati comunque.'));
    }
    for (const p of [p1, p2]) {
      const ing = ingress.get(p);
      if (ing) {
        const a = SIGNS[ing.before]!.nameIt, b = SIGNS[ing.after]!.nameIt;
        top.appendChild(el('p', 'cc-note',
          `Attenzione: nel giorno di nascita ${di(p.name)} il Sole entra in ${b} intorno alle ${ing.time} (ora locale). `
          + `Se la nascita è prima di quell'ora il Sole è in ${a}, se è dopo è in ${b}. Senza l'ora usiamo la posizione di mezzogiorno.`));
      }
    }
    box.appendChild(top);

    // 2. The two charts in one line each
    const facts = el('section', 'cc-facts cc-reveal');
    [p1, p2].forEach((p, idx) => {
      const c = el('div', 'cc-card cc-fact');
      c.appendChild(el('p', 'cc-label', p.name));
      const ul = el('ul', 'cc-fact__list');
      const row = (k: string, v: string): void => {
        const li = el('li');
        li.append(el('span', 'cc-fact__k', k), el('span', 'cc-fact__v', v));
        ul.appendChild(li);
      };
      row('Sole', fmtLon(p.lon.sun!));
      if (p.timeUnknown) {
        const arc = p.arcs.moon!;
        row('Luna', `tra ${fmtLon(arc.start)} e ${fmtLon(arc.start + arc.span)}`);
        row('Ascendente', 'serve l’ora di nascita');
      } else {
        row('Luna', fmtLon(p.lon.moon!));
        row('Ascendente', fmtLon(p.lon.asc!));
      }
      row('Venere', fmtLon(p.lon.venus!));
      row('Marte', fmtLon(p.lon.mars!));
      c.appendChild(ul);
      // Her form's own clock-change sentences (calc/clock-change.ts), never new copy.
      if (p.birth.timeNote) {
        const note = el('div', 'cc-note cc-note--time');
        note.setAttribute('role', 'note');
        note.appendChild(el('p', 'cc-note__text', p.birth.timeNote));
        if (p.birth.overlap) {
          const sw = el('button', 'cc-btn cc-btn--ghost cc-btn--small', overlapSwitchLabel(p.birth.overlap));
          sw.type = 'button';
          sw.addEventListener('click', () => onSwitch(idx));
          note.appendChild(sw);
        }
        c.appendChild(note);
      }
      facts.appendChild(c);
    });
    box.appendChild(facts);

    // 3. The main aspects between the two charts
    const certain = all.filter((x) => !x.uncertain);
    const possible = all.filter((x) => x.uncertain);

    const asp = el('section', 'cc-aspects cc-reveal');
    asp.appendChild(el('h2', 'cc-h2', 'Gli aspetti principali tra le vostre carte'));
    asp.appendChild(el('p', 'cc-sub', 'Dal più forte al più leggero: prima gli aspetti più esatti tra i pianeti più personali.'));
    if (!certain.length) {
      asp.appendChild(el('p', 'cc-empty', 'Nessun aspetto principale preciso tra Sole, Luna, Mercurio, Venere, Marte e Ascendente con le orbite usate.'));
    }
    const list = el('ol', 'cc-list');
    const SHOWN = 6;
    certain.forEach((x, i) => {
      const card = this.aspectCard(x, p1, p2, i);
      if (i >= SHOWN) card.hidden = true;
      list.appendChild(card);
    });
    asp.appendChild(list);
    if (certain.length > SHOWN) {
      const more = el('button', 'cc-btn cc-btn--ghost cc-more', `Mostra tutti gli aspetti (${certain.length})`);
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.addEventListener('click', () => {
        const open = more.getAttribute('aria-expanded') !== 'true';
        list.querySelectorAll<HTMLElement>('.cc-aspect').forEach((c, i) => {
          if (i < SHOWN) return;
          c.hidden = !open;
          if (open) { c.style.setProperty('--i', String(Math.min(i - SHOWN, 8))); c.classList.remove('is-shown'); void c.offsetWidth; c.classList.add('is-shown'); }
        });
        more.setAttribute('aria-expanded', String(open));
        more.textContent = open ? 'Mostra solo i principali' : `Mostra tutti gli aspetti (${certain.length})`;
      });
      asp.appendChild(more);
    }
    if (possible.length) {
      asp.appendChild(el('h3', 'cc-h3', 'Aspetti possibili (dipendono dall’ora di nascita)'));
      asp.appendChild(el('p', 'cc-sub',
        'Senza l’ora la Luna si conosce solo come un tratto di 12-15 gradi: questi aspetti ci sono in una parte della giornata, non per forza nel momento della nascita.'));
      const l2 = el('ul', 'cc-list cc-list--possible');
      possible.forEach((x, i) => l2.appendChild(this.aspectCard(x, p1, p2, i)));
      asp.appendChild(l2);
    }
    const how = el('details', 'cc-how');
    how.appendChild(el('summary', '', 'Come ordiniamo gli aspetti'));
    const o = this.rules.orbite;
    how.appendChild(el('p', '',
      `Consideriamo cinque aspetti: congiunzione e opposizione (fino a ${o.conjunction}°), trigono e quadrato (fino a ${o.trine}°), `
      + `sestile (fino a ${o.sextile}°), con ${this.rules.bonusLuminari}° in più quando è coinvolto il Sole o la Luna. `
      + `Ogni aspetto pesa di più quanto più è esatto e quanto più i pianeti sono personali: ${weightOrder(this.rules.pesi)}.`));
    // 0.8.4: the prototype's last sentence ("Non diamo un punteggio unico in centesimi…") is gone: the page now has one
    asp.appendChild(how);
    box.appendChild(asp);

    // 4. Next steps: consult, share, (article), newsletter
    const next = el('section', 'cc-next cc-reveal');
    next.appendChild(el('h2', 'cc-next__h', 'Vuoi leggere la vostra sinastria con Amata?'));
    next.appendChild(el('p', 'cc-next__t',
      'Il calcolatore mostra i contatti principali; una lettura di coppia li mette in relazione con le due carte complete.'));
    const row = el('div', 'cc-next__actions');
    if (this.cfg.consultUrl) row.appendChild(linkEl('cc-btn cc-btn--primary', this.cfg.consultText, this.cfg.consultUrl, true));
    const share = el('button', 'cc-btn cc-btn--ghost', 'Condividi il risultato');
    share.type = 'button';
    const shareMsg = el('p', 'cc-share-msg');
    shareMsg.setAttribute('role', 'status');
    share.addEventListener('click', () => void this.shareResult(p1, p2, sign1.nameIt, sign2.nameIt, certain, score.total, shareMsg));
    row.appendChild(share);
    next.append(row, shareMsg);
    if (this.cfg.sinastriaUrl) {
      const more = el('p', 'cc-next__more');
      more.appendChild(linkEl('cc-next__link', 'Leggi l’articolo sulla sinastria di coppia', this.cfg.sinastriaUrl));
      next.appendChild(more);
    }
    box.appendChild(next);

    if (this.cfg.newsletter) box.appendChild(this.newsletterBox(sign1.nameIt, sign2.nameIt));
  }

  /** 0.8.4: the headline percentage, its band sentence, the three bars and "Come calcoliamo il punteggio".
   * Every word comes from testi.json (BOZZA) through textContent; numbers are integers from coupleScore. */
  private scoreCard(s: CoupleScore): HTMLElement {
    const t = this.texts?.punteggio;
    const n0 = ++uid;
    const sec = el('section', 'cc-card cc-score cc-reveal');
    const hid = `cc-${n0}-score`;
    sec.setAttribute('aria-labelledby', hid);

    const head = el('div', 'cc-score__head');
    const label = el('h2', 'cc-label cc-score__title', t?.titolo || SCORE_FALLBACK.titolo);
    label.id = hid;
    const num = el('p', 'cc-score__num');
    num.append(el('span', 'cc-score__value', String(s.total)), el('span', 'cc-score__pct', '%'));
    head.append(label, num);
    const band = this.bandText(s.total);
    const bandEl = band ? this.readingEl(band, 'punteggio') : null;
    if (bandEl) { bandEl.classList.add('cc-score__band'); head.appendChild(bandEl); }
    if (s.lessCertain) {
      head.appendChild(el('p', 'cc-note cc-note--score', t?.senzaOra || SCORE_FALLBACK.senzaOra));
    }
    sec.appendChild(head);

    const bars = el('ul', 'cc-bars');
    SCORE_GROUPS.forEach((g, i) => {
      const v = s.groups[g];
      const name = t?.etichette[g] || SCORE_FALLBACK.etichette[g];
      const li = el('li', 'cc-bar');
      li.style.setProperty('--i', String(i));
      // role=meter: its children are presentational, so the name and the number are given as attributes
      const meter = el('div', `cc-bar__meter cc-bar--${g}`);
      meter.setAttribute('role', 'meter');
      meter.setAttribute('aria-label', name);
      meter.setAttribute('aria-valuemin', '0');
      meter.setAttribute('aria-valuemax', '100');
      meter.setAttribute('aria-valuenow', String(v));
      meter.setAttribute('aria-valuetext', `${v} su 100`);
      const top = el('div', 'cc-bar__top');
      top.append(el('span', 'cc-bar__label', name), el('span', 'cc-bar__value', String(v)));
      const track = el('div', 'cc-bar__track');
      const fill = el('span', 'cc-bar__fill');
      fill.style.setProperty('--v', String(v / 100));
      track.appendChild(fill);
      meter.append(top, track);
      li.appendChild(meter);
      const desc = t?.descrizioni[g];
      if (desc) li.appendChild(el('p', 'cc-bar__desc', desc));
      bars.appendChild(li);
    });
    sec.appendChild(bars);

    if (t?.spiegazione) {
      const how = el('details', 'cc-how cc-how--score');
      how.appendChild(el('summary', '', 'Come calcoliamo il punteggio'));
      const p = el('p', '', t.spiegazione);
      const dt = this.draftTag('punteggio');
      if (dt) p.prepend(dt, ' ');
      how.appendChild(p);
      sec.appendChild(how);
    }
    return sec;
  }

  /** The band sentence: the band with the highest threshold not above the score. */
  private bandText(total: number): string {
    const f = this.texts?.punteggio.fasce ?? {};
    let best = -Infinity, text = '';
    for (const [k, v] of Object.entries(f)) {
      const th = Number(k);
      if (Number.isFinite(th) && th <= total && th > best) { best = th; text = v; }
    }
    return text;
  }

  private aspectCard(x: SynAspect, p1: PersonChart, p2: PersonChart, i: number): HTMLLIElement {
    const li = el('li', 'cc-aspect');
    li.style.setProperty('--i', String(Math.min(i, 8)));
    const meta = aspectMeta(x.type);
    const head = el('div', 'cc-aspect__head');
    const glyphs = el('span', 'cc-aspect__glyphs');
    glyphs.setAttribute('aria-hidden', 'true');
    glyphs.append(el('span', 'cc-pl', this.bodyGlyph(x.a)), el('span', `cc-asp cc-asp--${x.type}`, textGlyph(meta.symbol)), el('span', 'cc-pl', this.bodyGlyph(x.b)));
    const title = el('h3', 'cc-aspect__title',
      `${this.bodyName(x.a)} ${this.di(p1.name)} · ${meta.nameIt.toLowerCase()} · ${this.bodyName(x.b)} ${this.di(p2.name)}`);
    head.append(glyphs, title);
    li.appendChild(head);
    const m = el('p', 'cc-aspect__meta');
    const label = this.strengthLabel(x);
    m.append(el('span', `cc-badge cc-badge--${label.replace(' ', '-')}`, label),
      el('span', '', x.uncertain ? ' · si forma solo in una parte della giornata' : ` · orbita ${fmtOrb(x.orb)}`));
    li.appendChild(m);
    const r = this.readingEl(this.aspectReading(x), 'aspetti');
    if (r) li.appendChild(r);
    return li;
  }

  private shareUrl(): string {
    return this.cfg.shareUrl || location.origin + location.pathname;
  }

  private async shareResult(p1: PersonChart, p2: PersonChart, n1: string, n2: string, certain: SynAspect[], pct: number, msg: HTMLElement): Promise<void> {
    // Names and signs only: never birth dates, times or places, never in the URL (owner, 2026-12-04).
    // 0.8.4: the first line carries the percentage; its template (testi.json) can only use these five values.
    const top = certain.slice(0, 3).map((x) =>
      `${this.bodyName(x.a)} ${this.di(p1.name)} · ${aspectMeta(x.type).nameIt.toLowerCase()} · ${this.bodyName(x.b)} ${this.di(p2.name)}`);
    const tpl = this.texts?.punteggio.condividi || SCORE_FALLBACK.condividi;
    const first = this.fill(tpl, { nome1: p1.name, nome2: p2.name, segno1: n1, segno2: n2, percentuale: String(pct) }).trim();
    const text = [first,
      ...(top.length ? ['Aspetti principali: ' + top.join('; ') + '.'] : []),
      'Calcolala anche tu con il calcolatore di Amata Gioviale:'].join('\n');
    const url = this.shareUrl();
    const full = `${text} ${url}`;
    msg.replaceChildren();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Compatibilità di coppia', text, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(full);
      msg.textContent = 'Testo copiato: incollalo dove vuoi.';
      return;
    } catch { /* clipboard not allowed here: show the text instead */ }
    const box = el('textarea', 'cc-share-box');
    box.readOnly = true;
    box.rows = 4;
    box.value = full;
    box.setAttribute('aria-label', 'Testo da condividere');
    msg.append(el('span', '', 'Copia questo testo e incollalo dove vuoi:'), box);
    box.focus();
    box.select();
  }

  /** Only when the widget switch is on AND the server holds a Brevo key (the PHP decides).
   * Sends: email, the two Sun signs, the consent flag, the honeypot. Nothing else. */
  private newsletterBox(segno1: string, segno2: string): HTMLElement {
    const ep = this.cfg.newsletter!.endpoint;
    const n0 = ++uid;
    const sec = el('section', 'cc-news cc-reveal');
    // 0.8.2 (owner, decision 47): a NEWSLETTER SIGN-UP WITH A BONUS. One tick, never pre-ticked; the result above
    // never depends on it and the copy does not suggest it does. New sentences, for Amata's approval.
    sec.appendChild(el('h2', 'cc-news__h', 'Iscriviti alla newsletter di Amata'));
    sec.appendChild(el('p', 'cc-news__t',
      'Se ti iscrivi, la prima email che ricevi contiene i vostri due segni e il link per tornare a questo calcolatore. '
      + 'Il risultato qui sopra resta tuo anche senza iscrizione. I dati di nascita non vengono inviati.'));
    const f = el('form', 'cc-news__form');
    f.noValidate = true;
    const lab = el('label', 'cc-news__label');
    lab.appendChild(el('span', 'cc-name__label', 'La tua email'));
    const inp = el('input', 'amata-tn-place__input');
    inp.type = 'email';
    inp.name = 'email';
    inp.autocomplete = 'email';
    inp.required = true;
    inp.maxLength = 254;
    inp.placeholder = 'nome@esempio.it';
    lab.appendChild(inp);

    // Honeypot: off-screen, out of the tab order, hidden from assistive tech.
    const hpWrap = el('div', 'cc-hp');
    hpWrap.setAttribute('aria-hidden', 'true');
    const hp = el('input');
    hp.type = 'text';
    hp.name = 'sito';
    hp.tabIndex = -1;
    hp.autocomplete = 'off';
    hpWrap.appendChild(hp);

    const consentId = `cc-${n0}-consent`;
    const consentRow = el('div', 'cc-news__consent');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.id = consentId;
    const cl = el('label', '',
      'Mi iscrivo alla newsletter di Amata Gioviale: la prima email mi porta i nostri due segni e il link per tornare qui. '
      + 'Posso cancellarmi quando voglio.');
    cl.htmlFor = consentId;
    const consentText = el('div', 'cc-news__consent-text');
    consentText.appendChild(cl);
    if (this.cfg.privacyUrl) {
      consentText.append(' ', linkEl('cc-news__pp', 'Informativa sulla privacy', this.cfg.privacyUrl, true));
    }
    consentRow.append(cb, consentText);

    const btn = el('button', 'cc-btn cc-btn--primary', 'Iscrivimi');
    btn.type = 'submit';
    const out = el('p', 'cc-news__out');
    out.setAttribute('role', 'status');
    // email, then consent, then the button: the visitor reads what they agree to before sending
    f.append(lab, consentRow, btn, hpWrap);

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = inp.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        out.textContent = 'Controlla l’indirizzo email.';
        inp.focus();
        return;
      }
      if (!cb.checked) {
        out.textContent = 'Per iscriverti, spunta la casella qui sopra.';
        cb.focus();
        return;
      }
      btn.disabled = true;
      out.textContent = 'Invio in corso…';
      try {
        // 0.8.1 (security review INFO-7): never wait longer than 10 s (the server gives Brevo 5 s)
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 10000);
        const res = await fetch(ep, {
          method: 'POST',
          signal: ac.signal,
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, segno1, segno2, consenso: true, sito: hp.value }),
        });
        clearTimeout(timer);
        if (res.ok) {
          out.textContent = 'Fatto: controlla la tua casella e conferma l’iscrizione dall’email che ti abbiamo mandato.';
          f.reset();
        } else if (res.status === 429) {
          // 0.8.2: the daily ceiling (decision 46) says so plainly; the per-IP limit keeps its sentence
          const code = await res.json().then((j: { code?: unknown }) => j?.code, () => null);
          out.textContent = code === 'daily_limit'
            ? 'Per oggi le iscrizioni da questa pagina sono chiuse: riprova domani.'
            : 'Troppe richieste in poco tempo. Riprova più tardi.';
        } else if (res.status === 400) {
          out.textContent = 'Controlla l’indirizzo email.';
        } else {
          out.textContent = 'Non è stato possibile inviare la richiesta. Riprova più tardi.';
        }
      } catch {
        out.textContent = 'Non è stato possibile inviare la richiesta. Riprova più tardi.';
      } finally {
        btn.disabled = false;
      }
    });
    sec.append(f, out);
    return sec;
  }
}

function mountAll(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-amata-compatibility]')) {
    if (root.dataset.amataMounted === '1') continue;
    root.dataset.amataMounted = '1';
    void new CompatApp(root, parseConfig(root)).mount();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountAll, { once: true });
} else {
  mountAll();
}

import type { BirthData, ClockOverlap, HouseSystem } from '../calc/types';
import { resolveLocalTime } from '../calc/timezone';
import { overlapNote } from '../calc/clock-change';
import { PlaceAutocomplete, type SelectedPlace } from './PlaceAutocomplete';

export interface BirthFormDefaults {
  date?: { day: number; month: number; year: number };
  time?: { hour: number; minute: number; unknown?: boolean };
  place?: SelectedPlace;
  houseSystem?: HouseSystem;
  /** the data came from an entry the visitor chose to keep (the box starts ticked) */
  remembered?: boolean;
}

export interface BirthFormOptions {
  defaults?: BirthFormDefaults;
  houseSystem: HouseSystem;
  allowHouseSwitch: boolean;
  onSubmit: (data: BirthData, place: SelectedPlace) => void;
  /** 0.6.0, ascendant mode: no result without a birth time. Ticking "non conosco
   * l'ora" then shows `unknownTimeText` and keeps the button off, instead of
   * calculating at noon. */
  requireTime?: boolean;
  /** with requireTime: "non conosco l'ora" is still allowed, and the data comes back
   * with timeUnknown — the caller shows only what does not depend on the time (Amata's
   * copy, Part B: the Moon and the zodiac sign, never an Ascendant) */
  allowNoTime?: boolean;
  unknownTimeText?: string;
  /** a link under the unknown-time line ("Come trovare la tua ora di nascita") */
  unknownTimeAction?: { text: string; href: string };
  submitLabel?: string;
  /** heading over the form (ascendant mode: "Calcola il tuo Ascendente") */
  title?: string;
  /** help lines under the time and the place */
  timeHint?: string;
  placeHint?: string;
  /** error when no place was picked from the list */
  placeMissingText?: string;
  /** 0.6.0 (owner, 2026-11-20): "Ricorda i miei dati su questo dispositivo", OPT-IN —
   * unticked unless the visitor ticked it on an earlier visit; unticking calls
   * onChange(false) at once so the saved entry goes before any submit */
  remember?: { label: string; hint?: string[]; checked: boolean; onChange: (checked: boolean) => void };
  /** 0.8.1 (QA F1): move focus to the first wrong field on a failed submit (default true). A caller
   * that submits several forms at once (the couple calculator) turns it off and focuses itself. */
  focusOnError?: boolean;
}

/** Default line for the ascendant mode when the birth time is unknown (the widget
 * setting overrides it). */
export const DEFAULT_UNKNOWN_TIME_TEXT = "Senza l'ora non si può calcolare l'Ascendente: in un solo giorno sorgono "
  + "tutti e dodici i segni. Cerca l'orario sulla copia integrale dell'atto di nascita, oppure calcola l'Ascendente "
  + "all'inizio e alla fine della fascia in cui pensi di essere nato.";

let hintSerial = 0;

/** A help line under a field, tied to its inputs with aria-describedby. */
function hint(text: string, inputs: HTMLElement[]): HTMLElement {
  const id = `amata-tn-hint-${++hintSerial}`;
  const p = createEl('p', { class: 'amata-tn-form__hint', id });
  p.textContent = text;
  for (const i of inputs) {
    const prev = i.getAttribute('aria-describedby');
    i.setAttribute('aria-describedby', prev ? `${prev} ${id}` : id);
  }
  return p;
}

const HOUSE_SYSTEM_LABELS: Record<HouseSystem, string> = {
  placidus: 'Placidus',
  koch: 'Koch',
  equal: 'Equal',
  whole_sign: 'Whole Sign',
  campanus: 'Campanus',
  regiomontanus: 'Regiomontanus',
};

export class BirthForm {
  readonly element: HTMLFormElement;
  private readonly dayInput: HTMLInputElement;
  private readonly monthInput: HTMLInputElement;
  private readonly yearInput: HTMLInputElement;
  private readonly hourInput: HTMLInputElement;
  private readonly minuteInput: HTMLInputElement;
  private readonly unknownTimeCheckbox: HTMLInputElement;
  private readonly place: PlaceAutocomplete;
  private readonly houseSelect: HTMLSelectElement | null;
  private readonly submitButton: HTMLButtonElement;
  private readonly errorBox: HTMLElement;
  private readonly requireTime: boolean;
  private readonly allowNoTime: boolean;
  private readonly unknownTimeText: string;
  private readonly unknownNote: HTMLElement | null;
  private readonly placeMissingText: string;
  private rememberBox: HTMLInputElement | null = null;
  private readonly focusOnError: boolean;
  /** 0.8.1: the inputs the current error is about (marked aria-invalid, tied to the error box) */
  private invalid: HTMLElement[] = [];

  private currentPlace: SelectedPlace | null;
  private readonly defaultHouseSystem: HouseSystem;

  constructor(options: BirthFormOptions) {
    this.defaultHouseSystem = options.houseSystem;
    this.requireTime = options.requireTime === true;
    this.allowNoTime = this.requireTime && options.allowNoTime === true;
    this.unknownTimeText = (options.unknownTimeText ?? '').trim() || DEFAULT_UNKNOWN_TIME_TEXT;
    this.placeMissingText = (options.placeMissingText ?? '').trim()
      || "Seleziona il luogo di nascita dall'elenco o inserisci le coordinate manualmente.";
    const d = options.defaults ?? {};

    this.element = createEl('form', { class: 'amata-tn-form', novalidate: 'novalidate' }) as HTMLFormElement;
    if (options.title && options.title.trim()) {
      const h = createEl('h2', { class: 'amata-tn-form__title' });
      h.textContent = options.title.trim();
      this.element.appendChild(h);
    }

    // Row: date
    const dateRow = field('Data di nascita', 'amata-tn-form__date');
    this.dayInput = numberInput('GG', 1, 31, d.date?.day);
    this.monthInput = numberInput('MM', 1, 12, d.date?.month);
    this.yearInput = numberInput('AAAA', 1900, 2099, d.date?.year, 4);
    const dateInputs = createEl('div', { class: 'amata-tn-form__date-grid' });
    dateInputs.appendChild(labeled('Giorno', this.dayInput));
    dateInputs.appendChild(labeled('Mese', this.monthInput));
    dateInputs.appendChild(labeled('Anno', this.yearInput));
    dateRow.appendChild(dateInputs);
    this.element.appendChild(dateRow);

    // Row: time
    const timeRow = field('Ora di nascita', 'amata-tn-form__time');
    this.hourInput = numberInput('HH', 0, 23, d.time?.hour);
    this.minuteInput = numberInput('MM', 0, 59, d.time?.minute);
    const timeInputs = createEl('div', { class: 'amata-tn-form__time-grid' });
    timeInputs.appendChild(labeled('Ora', this.hourInput));
    timeInputs.appendChild(labeled('Minuto', this.minuteInput));
    timeRow.appendChild(timeInputs);
    if (options.timeHint && options.timeHint.trim()) {
      timeRow.appendChild(hint(options.timeHint.trim(), [this.hourInput, this.minuteInput]));
    }

    this.unknownTimeCheckbox = createEl('input', { type: 'checkbox' }) as HTMLInputElement;
    if (d.time?.unknown) this.unknownTimeCheckbox.checked = true;
    const unknownLabel = createEl('label', { class: 'amata-tn-form__unknown-time' });
    unknownLabel.appendChild(this.unknownTimeCheckbox);
    const unknownSpan = createEl('span');
    unknownSpan.textContent = this.requireTime
      ? "Non conosco l'ora di nascita"
      : 'Non conosco l\'ora esatta (userò mezzogiorno — case e Ascendente saranno approssimativi)';
    unknownLabel.appendChild(unknownSpan);
    timeRow.appendChild(unknownLabel);
    if (this.requireTime) {
      // a live region, so a screen reader hears the line the moment the box is ticked
      this.unknownNote = createEl('p', { class: 'amata-tn-form__unknown-note', role: 'status', 'aria-live': 'polite' });
      this.unknownNote.setAttribute('hidden', '');
      const noteText = createEl('span', { class: 'amata-tn-form__unknown-text' });
      this.unknownNote.appendChild(noteText);
      const action = options.unknownTimeAction;
      if (action && action.text.trim() && /^(#|\/|https?:\/\/)/i.test(action.href.trim())) {
        const a = createEl('a', { class: 'amata-tn-form__unknown-action', href: action.href.trim() });
        a.textContent = action.text.trim();
        this.unknownNote.appendChild(a);
      }
      timeRow.appendChild(this.unknownNote);
    } else {
      this.unknownNote = null;
    }
    this.element.appendChild(timeRow);

    // Row: place
    const placeRow = field('Luogo di nascita', 'amata-tn-form__place');
    // 0.8.1 (QA F1): the visible label names the city search (it was named by its placeholder)
    const placeLabel = placeRow.querySelector('.amata-tn-form__label') as HTMLElement;
    placeLabel.id = `amata-tn-place-label-${++hintSerial}`;
    this.currentPlace = d.place ?? null;
    this.place = new PlaceAutocomplete({
      labelId: placeLabel.id,
      initial: this.currentPlace,
      onChange: (place) => {
        this.currentPlace = place;
        this.updateSubmitState();
      },
    });
    placeRow.appendChild(this.place.element);
    if (options.placeHint && options.placeHint.trim()) {
      // right under the city box, above the "coordinate manuali" switch
      const inputs = Array.from(this.place.element.querySelectorAll<HTMLElement>('.amata-tn-place__input'));
      const h = hint(options.placeHint.trim(), inputs);
      const wrap = this.place.element.querySelector('.amata-tn-place__input-wrap');
      if (wrap && wrap.parentNode === this.place.element) wrap.after(h);
      else placeRow.appendChild(h);
    }
    this.element.appendChild(placeRow);

    // Row: house system (optional)
    if (options.allowHouseSwitch) {
      const houseRow = field('Sistema delle case', 'amata-tn-form__houses');
      this.houseSelect = createEl('select', { class: 'amata-tn-form__select' }) as HTMLSelectElement;
      for (const [key, label] of Object.entries(HOUSE_SYSTEM_LABELS)) {
        const opt = createEl('option', { value: key }) as HTMLOptionElement;
        opt.textContent = label;
        if (key === (d.houseSystem ?? options.houseSystem)) opt.selected = true;
        this.houseSelect.appendChild(opt);
      }
      houseRow.appendChild(this.houseSelect);
      this.element.appendChild(houseRow);
    } else {
      this.houseSelect = null;
    }

    // Submit
    // 0.6.0: the opt-in to keep the data on this device, right above the button
    if (options.remember) {
      const row = createEl('label', { class: 'amata-tn-form__remember' });
      const box = createEl('input', { type: 'checkbox' }) as HTMLInputElement;
      box.checked = options.remember.checked === true;
      const span = createEl('span');
      span.textContent = options.remember.label;
      row.appendChild(box);
      row.appendChild(span);
      const onChange = options.remember.onChange;
      box.addEventListener('change', () => onChange(box.checked));
      const wrap = createEl('div', { class: 'amata-tn-form__remember-wrap' });
      wrap.appendChild(row);
      const lines = (options.remember.hint ?? []).filter((l) => l.trim());
      if (lines.length) wrap.appendChild(hint(lines.join(' '), [box]));
      this.element.appendChild(wrap);
      this.rememberBox = box;
    }

    this.submitButton = createEl('button', {
      type: 'submit',
      class: 'amata-tn-form__submit',
    }) as HTMLButtonElement;
    this.submitButton.textContent = options.submitLabel ?? 'Calcola il tema natale';
    this.element.appendChild(this.submitButton);

    // 0.8.1 (QA F1): the error is announced (role alert) and tied to the field(s) it is about
    // (aria-describedby + aria-invalid, set in showError); it had no id, role or live region.
    this.errorBox = createEl('div', {
      class: 'amata-tn-form__error', id: `amata-tn-form-error-${++hintSerial}`, role: 'alert', hidden: '',
    });
    this.element.appendChild(this.errorBox);
    this.focusOnError = options.focusOnError !== false;

    this.element.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSubmit(options.onSubmit);
    });

    [this.dayInput, this.monthInput, this.yearInput, this.hourInput, this.minuteInput, this.unknownTimeCheckbox]
      .forEach((el) => el.addEventListener('input', () => this.updateSubmitState()));

    this.updateSubmitState();
  }

  /** the visitor's choice in "Ricorda i miei dati su questo dispositivo" (false when absent) */
  get remember(): boolean {
    return this.rememberBox?.checked === true;
  }

  private handleSubmit(onSubmit: (data: BirthData, place: SelectedPlace) => void): void {
    this.clearError();
    const validation = this.collect();
    if (!validation.ok) {
      this.showError(validation.message, validation.field);
      if (this.focusOnError) this.focusFirstInvalid();
      return;
    }
    onSubmit(validation.data, validation.place);
  }

  /** 0.8.1 (QA F5): start the city-list download now (the couple calculator calls it at first focus). */
  preloadPlaces(): void {
    this.place.preload();
  }

  /** 0.8.1 (QA F1): focus the first field the current error is about; false when there is none. */
  focusFirstInvalid(): boolean {
    const first = this.invalid[0];
    if (!first) return false;
    first.focus();
    return true;
  }

  private placeFail(): { ok: false; message: string; field: 'place' } {
    // 0.8.2 (QA N2): with coordinates typed in, what is wrong with them is ALREADY written under the
    // field (the place status, a live region tied to the field). The error box stays empty, so the visitor reads
    // one message; the field is still marked invalid and focused.
    if (this.place.getProblem()) return { ok: false, message: '', field: 'place' };
    return { ok: false, message: this.placeMissingText, field: 'place' };
  }

  private collect(): { ok: true; data: BirthData; place: SelectedPlace } | { ok: false; message: string; field: 'date' | 'time' | 'place' } {
    const day = parseIntOrNaN(this.dayInput.value);
    const month = parseIntOrNaN(this.monthInput.value);
    const year = parseIntOrNaN(this.yearInput.value);

    // 0.8.1 (QA F10): an empty date is asked for, not called "non valida"
    if (!this.dayInput.value.trim() && !this.monthInput.value.trim() && !this.yearInput.value.trim()
      && !this.dayInput.validity.badInput && !this.monthInput.validity.badInput && !this.yearInput.validity.badInput) {
      return { ok: false, message: 'Inserisci la data di nascita: giorno, mese e anno.', field: 'date' };
    }
    if (!isValidDate(year, month, day)) {
      return { ok: false, message: 'La data inserita non è valida.', field: 'date' };
    }

    let hour: number;
    let minute: number;
    if (this.unknownTimeCheckbox.checked && this.requireTime && !this.allowNoTime) {
      // no noon stand-in: an Ascendant at noon would be a made-up result
      return { ok: false, message: this.unknownTimeText, field: 'time' };
    }
    if (this.unknownTimeCheckbox.checked && this.allowNoTime) {
      const place = this.currentPlace;
      if (!place) return this.placeFail();
      // hour and minute are placeholders the caller must not use (timeUnknown)
      const noon = resolveLocalTime(place.tz, year, month, day, 12, 0);
      return {
        ok: true,
        data: {
          year, month, day, hour: 12, minute: 0,
          lat: place.lat, lng: place.lng, tz: place.tz,
          tzOffset: noon.kind === 'gap' ? noon.offsetAfter : noon.offsetHours,
          houseSystem: (this.houseSelect?.value as HouseSystem | undefined) ?? this.defaultHouseSystem,
          placeName: place.name + (place.region ? `, ${place.region}` : ''),
          timeUnknown: true,
        },
        place,
      };
    }
    if (this.unknownTimeCheckbox.checked) {
      hour = 12; minute = 0;
    } else {
      hour = parseIntOrNaN(this.hourInput.value);
      minute = parseIntOrNaN(this.minuteInput.value);
      // 0.8.1 (QA F10): an empty time is asked for, not "deve essere tra 0 e 23"
      if (!this.hourInput.value.trim() && !this.minuteInput.value.trim()
        && !this.hourInput.validity.badInput && !this.minuteInput.validity.badInput) {
        return {
          ok: false, field: 'time',
          message: this.allowNoTime || !this.requireTime
            ? "Inserisci l'ora di nascita, oppure spunta «Non conosco l'ora di nascita»."
            : "Inserisci l'ora di nascita.",
        };
      }
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
        return { ok: false, message: 'L\'ora deve essere tra 0 e 23.', field: 'time' };
      }
      if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
        return { ok: false, message: 'I minuti devono essere tra 0 e 59.', field: 'time' };
      }
    }

    const place = this.currentPlace;
    if (!place) {
      return this.placeFail();
    }

    // 0.5.1 (QA F10): a clock change can make a local time impossible (the
    // clocks jumped over it) or ambiguous (it happened twice). Say so, instead of
    // silently guessing an offset.
    const when = `${pad2(hour)}:${pad2(minute)} del ${pad2(day)}/${pad2(month)}/${year}`;
    // "ad Apia", "a Roma" — the euphonic d before a vowel a (0.5.2, task #2091)
    const where = place.name === 'Coordinate personalizzate' ? `nel fuso ${place.tz}` : `${prepA(place.name)} ${place.name}`;
    const local = resolveLocalTime(place.tz, year, month, day, hour, minute);
    if (local.kind === 'gap') {
      const jump = Math.round((local.offsetAfter - local.offsetBefore) * 60);
      if (Math.abs(jump) >= 23 * 60) {
        // A whole DAY was skipped (Samoa and Tokelau 30/12/2011, Kiritimati 31/12/1994):
        // the date never existed there, so say that, not "move the clock 1440 minutes".
        return {
          ok: false,
          field: 'date',
          message: `Il ${pad2(day)}/${pad2(month)}/${year} ${where} non è mai esistito: il paese ha saltato quel giorno `
            + `(${skippedSpan(year, month, day)}), passando all'altro lato della linea del cambiamento di data. `
            + 'Controlla la data di nascita.',
        };
      }
      const by = `di ${durationIt(Math.abs(jump))}`;
      return {
        ok: false,
        field: 'time',
        message: `L'ora ${when} non è mai esistita ${where}: quella notte gli orologi sono stati spostati avanti ${by} `
          + `(cambio dell'ora). Controlla l'ora sul certificato di nascita: se riporta proprio questo orario, `
          + `inseriscilo spostato avanti ${by}.`,
      };
    }
    const tzOffset = local.offsetHours;
    // 0.6.0 (#2485): the first occurrence stays the default, and the visitor now gets
    // a one-click switch to the second one beside the notice (ChartApp / AscendantApp).
    const overlap: ClockOverlap | undefined = local.kind === 'overlap'
      ? { first: local.offsetHours, second: local.otherOffset, chosen: 'first', when, where }
      : undefined;
    const timeNote = overlap ? overlapNote(overlap) : undefined;

    const houseSystem = (this.houseSelect?.value as HouseSystem | undefined) ?? this.defaultHouseSystem;

    return {
      ok: true,
      data: {
        year, month, day, hour, minute,
        lat: place.lat,
        lng: place.lng,
        tz: place.tz,
        tzOffset,
        houseSystem,
        placeName: place.name + (place.region ? `, ${place.region}` : ''),
        ...(timeNote ? { timeNote } : {}),
        ...(overlap ? { overlap } : {}),
      },
      place,
    };
  }

  private updateSubmitState(): void {
    if (!this.submitButton) return; // can fire during construction before button exists
    if (this.requireTime) {
      const unknown = this.unknownTimeCheckbox.checked;
      this.hourInput.disabled = unknown;
      this.minuteInput.disabled = unknown;
      if (this.unknownNote) {
        const noteText = this.unknownNote.querySelector('.amata-tn-form__unknown-text');
        if (unknown) {
          if (noteText) noteText.textContent = this.unknownTimeText;
          this.unknownNote.removeAttribute('hidden');
        } else {
          if (noteText) noteText.textContent = '';
          this.unknownNote.setAttribute('hidden', '');
        }
      }
      if (unknown && !this.allowNoTime) { this.submitButton.disabled = true; return; }
    }
    const partial = this.dayInput.value && this.monthInput.value && this.yearInput.value
      && (this.unknownTimeCheckbox.checked || (this.hourInput.value !== '' && this.minuteInput.value !== ''))
      && this.currentPlace !== null;
    this.submitButton.disabled = !partial;
  }

  private showError(msg: string, fieldName?: 'date' | 'time' | 'place'): void {
    this.errorBox.textContent = msg;
    // 0.8.2 (N2): an empty message = the reason is already shown under the field; the box stays hidden
    if (msg) this.errorBox.removeAttribute('hidden');
    // 0.8.1 (QA F1): mark the field(s) and tie the message to them
    const id = msg ? this.errorBox.id : '';
    this.invalid = fieldName === 'date' ? [this.dayInput, this.monthInput, this.yearInput]
      : fieldName === 'time' ? [this.hourInput, this.minuteInput].filter((i) => !i.disabled)
        : fieldName === 'place' ? [this.place.focusTarget()] : [];
    if (fieldName === 'date') {
      // only the parts that are empty or wrong, when that is knowable; else the whole date
      const bad = [this.dayInput, this.monthInput, this.yearInput].filter((i) => !i.value.trim() || i.validity.badInput);
      if (bad.length) this.invalid = bad;
    }
    if (fieldName === 'time' && !this.invalid.length) this.invalid = [this.unknownTimeCheckbox];
    for (const el of this.invalid) {
      el.setAttribute('aria-invalid', 'true');
      const prev = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      if (id && !prev.includes(id)) el.setAttribute('aria-describedby', [...prev, id].join(' '));
    }
  }

  /** public since 0.8.1: the couple calculator clears an error as soon as the visitor edits the form */
  clearError(): void {
    this.errorBox.textContent = '';
    this.errorBox.setAttribute('hidden', '');
    const id = this.errorBox.id;
    for (const el of this.invalid) {
      el.removeAttribute('aria-invalid');
      const rest = (el.getAttribute('aria-describedby') || '').split(' ').filter((t) => t && t !== id);
      if (rest.length) el.setAttribute('aria-describedby', rest.join(' '));
      else el.removeAttribute('aria-describedby');
    }
    this.invalid = [];
  }
}

function field(labelText: string, extraClass = ''): HTMLElement {
  const row = createEl('div', { class: `amata-tn-form__field ${extraClass}`.trim() });
  const label = createEl('div', { class: 'amata-tn-form__label' });
  label.textContent = labelText;
  row.appendChild(label);
  return row;
}

function numberInput(placeholder: string, min: number, max: number, value?: number, maxLength = 2): HTMLInputElement {
  const input = createEl('input', {
    type: 'number',
    inputmode: 'numeric',
    min: `${min}`,
    max: `${max}`,
    placeholder,
    maxlength: `${maxLength}`,
    class: 'amata-tn-form__num',
  }) as HTMLInputElement;
  if (value !== undefined) input.value = `${value}`;
  return input;
}

function labeled(text: string, input: HTMLInputElement): HTMLElement {
  const wrap = createEl('label', { class: 'amata-tn-form__num-wrap' });
  const span = createEl('span', { class: 'amata-tn-form__num-label' });
  span.textContent = text;
  wrap.appendChild(span);
  wrap.appendChild(input);
  return wrap;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const MONTHS_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
  'settembre', 'ottobre', 'novembre', 'dicembre'];

/** "a" or the euphonic "ad" before a place name starting with the vowel a
 * ("ad Apia", "ad Atene", "a Roma", "a Edimburgo"). Exported for the test suite. */
export function prepA(place: string): string {
  return /^[aàáâä]/i.test(place.trim()) ? 'ad' : 'a';
}

/** "un'ora", "2 ore", "30 minuti", "1 ora e 30 minuti". */
function durationIt(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h === 1 ? "un'ora" : `${h} ore`;
  if (!h) return `${m} minuti`;
  return m ? `${h === 1 ? '1 ora' : hours} e ${m} minuti` : hours;
}

/** "dal 29 al 31 dicembre", "dal 30 dicembre 1994 al 1° gennaio 1995" — the days
 * either side of a skipped date. Exported for the test suite. */
export function skippedSpan(year: number, month: number, day: number): string {
  const prev = new Date(Date.UTC(year, month - 1, day - 1));
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const d = (x: Date): string => (x.getUTCDate() === 1 ? '1°' : `${x.getUTCDate()}`);
  const m = (x: Date): string => MONTHS_IT[x.getUTCMonth()]!;
  if (prev.getUTCFullYear() !== next.getUTCFullYear()) {
    return `dal ${d(prev)} ${m(prev)} ${prev.getUTCFullYear()} al ${d(next)} ${m(next)} ${next.getUTCFullYear()}`;
  }
  if (prev.getUTCMonth() !== next.getUTCMonth()) return `dal ${d(prev)} ${m(prev)} al ${d(next)} ${m(next)}`;
  return `dal ${d(prev)} al ${d(next)} ${m(next)}`;
}

function parseIntOrNaN(s: string): number {
  if (!s.trim()) return NaN;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : NaN;
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function createEl(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

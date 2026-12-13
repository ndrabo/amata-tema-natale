import { loadCities, citiesReady } from '../data/cities';
import { buildCityIndex, searchCities, type CityMatch, type IndexedCity } from '../data/city-search';

/** Folded search keys for the whole dataset, built once per page on first search. */
let cityIndex: IndexedCity[] | null = null;

export interface SelectedPlace {
  name: string;
  lat: number;
  lng: number;
  tz: string;
  region?: string;
  country?: string;
}

export interface PlaceAutocompleteOptions {
  initial?: SelectedPlace | null;
  onChange: (place: SelectedPlace | null) => void;
  placeholder?: string;
  maxResults?: number;
  /** 0.8.1 (QA F1): id of the visible field label, so the input is named by it, not by its placeholder */
  labelId?: string;
}

let placeSerial = 0;

/** 0.8.1 (QA F10): the zone's UTC offsets in January and July, in hours (null if unreadable). */
function zoneOffsets(tz: string): number[] | null {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' });
    return [Date.UTC(2021, 0, 15, 12), Date.UTC(2021, 6, 15, 12)].map((t) => {
      const name = f.formatToParts(new Date(t)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
      const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
      return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) + Number(m[3] ?? 0) / 60) : 0;
    });
  } catch {
    return null;
  }
}

/** True when a valid zone is implausibly far from the coordinates' solar time (more than 3.5 hours in both
 * seasons): Napoli with America/New_York is caught, Spain, western China or India are not. */
export function zoneFarFromLongitude(tz: string, lng: number): boolean {
  const offs = zoneOffsets(tz);
  if (!offs) return false;
  const solar = lng / 15;
  return offs.every((o) => {
    let d = Math.abs(o - solar);
    if (d > 12) d = 24 - d;
    return d > 3.5;
  });
}

export class PlaceAutocomplete {
  readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly dropdown: HTMLElement;
  private readonly status: HTMLElement;
  private readonly manualToggle: HTMLAnchorElement;
  private readonly manualFields: HTMLElement;
  private readonly latInput: HTMLInputElement;
  private readonly lngInput: HTMLInputElement;
  private readonly tzInput: HTMLInputElement;

  private readonly uid: string;
  private selected: SelectedPlace | null = null;
  /** 0.8.1 (QA F10): what is wrong with the manual coordinates, in the visitor's words (null = nothing) */
  private manualError: string | null = null;
  private matches: CityMatch[] = [];
  private focusedIndex = -1;
  private queryCounter = 0;
  private loadStarted = false;
  private readonly maxResults: number;
  private readonly onChange: PlaceAutocompleteOptions['onChange'];

  constructor(options: PlaceAutocompleteOptions) {
    this.onChange = options.onChange;
    this.maxResults = options.maxResults ?? 10;

    this.element = createEl('div', { class: 'amata-tn-place' });
    this.uid = `amata-tn-place-${++placeSerial}`;

    // 0.8.1 (QA F1): an ARIA 1.2 combobox. The input owns the listbox, says whether it is open,
    // and points at the highlighted option, so a screen reader hears the city being chosen.
    const inputWrap = createEl('div', { class: 'amata-tn-place__input-wrap' });
    this.input = createEl('input', {
      type: 'text',
      class: 'amata-tn-place__input',
      placeholder: options.placeholder ?? 'Inizia a digitare una città…',
      autocomplete: 'off',
      spellcheck: 'false',
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
      'aria-controls': `${this.uid}-list`,
    }) as HTMLInputElement;
    if (options.labelId) this.input.setAttribute('aria-labelledby', options.labelId);
    inputWrap.appendChild(this.input);

    this.dropdown = createEl('ul', {
      class: 'amata-tn-place__dropdown',
      role: 'listbox',
      id: `${this.uid}-list`,
      hidden: 'hidden',
    });
    if (options.labelId) this.dropdown.setAttribute('aria-labelledby', options.labelId);
    inputWrap.appendChild(this.dropdown);

    this.element.appendChild(inputWrap);

    // a live region: "✓ Napoli …", a list that failed to load, a zone that does not exist are announced
    this.status = createEl('div', { class: 'amata-tn-place__status', id: `${this.uid}-status`, role: 'status', 'aria-live': 'polite' });
    this.input.setAttribute('aria-describedby', `${this.uid}-status`);
    this.element.appendChild(this.status);

    this.manualToggle = createEl('a', {
      href: '#',
      class: 'amata-tn-place__manual-toggle',
    }) as HTMLAnchorElement;
    this.manualToggle.textContent = 'Non trovi la tua città? Inserisci le coordinate manualmente';
    this.element.appendChild(this.manualToggle);

    this.manualFields = createEl('div', { class: 'amata-tn-place__manual', hidden: 'hidden' });
    this.latInput = manualNumberInput('Latitudine (°N)', 'es. 41.9028');
    this.lngInput = manualNumberInput('Longitudine (°E)', 'es. 12.4964');
    this.tzInput = manualTzInput('Fuso orario IANA', 'es. Europe/Rome');
    // 0.8.2 (N2): the status line is the one message about the coordinates; tie it to their fields too
    for (const i of [this.latInput, this.lngInput, this.tzInput]) i.setAttribute('aria-describedby', `${this.uid}-status`);
    this.manualFields.appendChild(this.latInput.parentElement!);
    this.manualFields.appendChild(this.lngInput.parentElement!);
    this.manualFields.appendChild(this.tzInput.parentElement!);
    this.element.appendChild(this.manualFields);

    this.attachEvents();

    if (options.initial) {
      this.setSelected(options.initial);
    }
  }

  getValue(): SelectedPlace | null {
    return this.selected;
  }

  /** 0.8.1 (QA F10): the true reason there is no place yet, when the visitor typed coordinates
   * (null when the manual fields are closed or nothing is wrong with them). */
  getProblem(): string | null {
    return this.manualFields.hasAttribute('hidden') ? null : this.manualError;
  }

  /** 0.8.1 (QA F1): the element to focus and mark invalid when the place is missing. */
  focusTarget(): HTMLInputElement {
    if (this.manualFields.hasAttribute('hidden')) return this.input;
    if (this.latInput.value === '' || this.latInput.validity.badInput) return this.latInput;
    if (this.lngInput.value === '' || this.lngInput.validity.badInput) return this.lngInput;
    return this.tzInput;
  }

  /** Start the city list download now (0.8.1, QA F5: the couple tool calls this at the first focus
   * anywhere in the form, not only in the place field). */
  preload(): void {
    this.ensureLoadStarted();
  }

  setSelected(place: SelectedPlace | null): void {
    this.selected = place;
    if (place) {
      this.input.value = place.name + (place.region ? `, ${place.region}` : '');
      this.setStatus(`✓ ${place.name} — ${place.lat.toFixed(4)}°, ${place.lng.toFixed(4)}° (${place.tz})`, 'ok');
    } else {
      this.input.value = '';
      this.setStatus('', 'idle');
    }
    this.onChange(place);
  }

  private attachEvents(): void {
    this.input.addEventListener('focus', () => {
      this.ensureLoadStarted();
      if (this.input.value.length >= 2) this.refreshMatches(this.input.value);
    });

    this.input.addEventListener('input', () => {
      this.ensureLoadStarted();
      this.selected = null;
      this.onChange(null);
      this.refreshMatches(this.input.value);
    });

    this.input.addEventListener('blur', () => {
      setTimeout(() => this.closeDropdown(), 150);
    });

    this.input.addEventListener('keydown', (e) => {
      if (this.dropdown.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); this.moveFocus(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); this.moveFocus(-1); }
      else if (e.key === 'Enter') {
        if (this.focusedIndex >= 0) {
          e.preventDefault();
          this.commitMatch(this.focusedIndex);
        }
      } else if (e.key === 'Escape') { this.closeDropdown(); }
    });

    this.manualToggle.addEventListener('click', (e) => {
      e.preventDefault();
      const hidden = this.manualFields.hasAttribute('hidden');
      if (hidden) {
        this.manualFields.removeAttribute('hidden');
        this.manualToggle.textContent = 'Usa la ricerca per città';
      } else {
        this.manualFields.setAttribute('hidden', 'hidden');
        this.manualToggle.textContent = 'Non trovi la tua città? Inserisci le coordinate manualmente';
      }
    });

    const onManualChange = () => this.tryCommitManual();
    this.latInput.addEventListener('input', onManualChange);
    this.lngInput.addEventListener('input', onManualChange);
    this.tzInput.addEventListener('input', onManualChange);
  }

  /** Kick off the cities download as soon as the user touches the place field. */
  private ensureLoadStarted(): void {
    if (this.loadStarted) return;
    this.loadStarted = true;
    loadCities().catch((err: unknown) => {
      console.error('[amata-tn] city load failed:', err);
      this.setStatus('Errore nel caricamento dell\'elenco città. Usa le coordinate manuali.', 'error');
    });
  }

  private async refreshMatches(query: string): Promise<void> {
    const q = query.trim().toLowerCase();
    const myQuery = ++this.queryCounter;

    if (q.length < 2) {
      this.matches = [];
      this.closeDropdown();
      return;
    }

    if (!citiesReady()) {
      this.showLoadingDropdown();
      try {
        await loadCities();
      } catch {
        return; // status already set by ensureLoadStarted
      }
      if (myQuery !== this.queryCounter) return; // a newer query superseded us
    }

    const cities = await loadCities();
    if (myQuery !== this.queryCounter) return;

    // 0.5.1 (QA F8): accent-insensitive, and other names count too —
    // "Korce" finds Korçë, "London" finds Londra (see data/city-search.ts).
    if (!cityIndex) cityIndex = buildCityIndex(cities);
    this.matches = searchCities(cityIndex, query, this.maxResults);
    this.focusedIndex = -1;
    this.renderDropdown();
  }

  private openDropdown(): void {
    this.dropdown.removeAttribute('hidden');
    this.input.setAttribute('aria-expanded', 'true');
  }

  private showLoadingDropdown(): void {
    this.dropdown.innerHTML = '';
    const li = createEl('li', { class: 'amata-tn-place__option amata-tn-place__option--loading', role: 'option', 'aria-disabled': 'true' });
    li.textContent = 'Caricamento dell\'elenco città…';
    this.dropdown.appendChild(li);
    this.openDropdown();
  }

  private renderDropdown(): void {
    this.dropdown.innerHTML = '';
    this.input.removeAttribute('aria-activedescendant');
    if (this.matches.length === 0) {
      const li = createEl('li', { class: 'amata-tn-place__option amata-tn-place__option--empty', role: 'option', 'aria-disabled': 'true' });
      li.textContent = 'Nessuna città trovata. Prova un\'altra ortografia o usa le coordinate manuali.';
      this.dropdown.appendChild(li);
      this.openDropdown();
      return;
    }
    this.matches.forEach(({ city, via }, i) => {
      const li = createEl('li', {
        class: 'amata-tn-place__option',
        role: 'option',
        id: `${this.uid}-opt-${i}`,
        'aria-selected': 'false',
        'data-index': `${i}`,
      });
      const name = createEl('span', { class: 'amata-tn-place__option-name' });
      // Matched through another name: show it, so "London" visibly became Londra
      name.textContent = via ? `${city.name} (${via})` : city.name;
      const meta = createEl('span', { class: 'amata-tn-place__option-meta' });
      meta.textContent = city.country === 'IT' ? city.region : `${city.region}, ${city.country}`;
      li.appendChild(name);
      li.appendChild(meta);
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.commitMatch(i);
      });
      this.dropdown.appendChild(li);
    });
    this.openDropdown();
  }

  private moveFocus(delta: number): void {
    if (this.matches.length === 0) return;
    this.focusedIndex = (this.focusedIndex + delta + this.matches.length) % this.matches.length;
    Array.from(this.dropdown.children).forEach((li, i) => {
      const on = i === this.focusedIndex;
      li.classList.toggle('is-focused', on);
      li.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        this.input.setAttribute('aria-activedescendant', li.id);
        (li as HTMLElement).scrollIntoView?.({ block: 'nearest' });
      }
    });
  }

  private commitMatch(i: number): void {
    const city = this.matches[i]?.city;
    if (!city) return;
    this.setSelected({
      name: city.name,
      lat: city.lat,
      lng: city.lng,
      tz: city.tz,
      region: city.region,
      country: city.country,
    });
    this.closeDropdown();
  }

  private closeDropdown(): void {
    this.dropdown.setAttribute('hidden', '');
    this.dropdown.innerHTML = '';
    this.focusedIndex = -1;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
  }

  private tryCommitManual(): void {
    const lat = parseFloat(this.latInput.value);
    const lng = parseFloat(this.lngInput.value);
    const tz = this.tzInput.value.trim();

    // 0.5.1 (QA F9): say what is wrong instead of only greying the button.
    // A number field holding text the browser cannot read reports value "" with
    // validity.badInput set, so "abc" is "non valida", not "manca".
    const problem = manualProblem(this.latInput, lat, -90, 90, 'La latitudine', 'tra −90 (Sud) e 90 (Nord)')
      ?? manualProblem(this.lngInput, lng, -180, 180, 'La longitudine', 'tra −180 (Ovest) e 180 (Est)')
      ?? (tz.length === 0 ? 'Manca il fuso orario (es. Europe/Rome).' : null);
    if (problem) {
      this.selected = null;
      this.manualError = problem;
      this.onChange(null);
      const touched = this.latInput.value !== '' || this.lngInput.value !== '' || tz.length > 0
        || this.latInput.validity.badInput || this.lngInput.validity.badInput;
      this.setStatus(touched ? problem : '', touched ? 'error' : 'idle');
      return;
    }

    {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
      } catch {
        // 0.8.2 (QA N2): ONE message, under the field; the form no longer repeats it in its error box
        this.manualError = `Il fuso orario "${tz}" non esiste: scrivi il nome di un fuso orario, per esempio Europe/Rome.`;
        this.setStatus(this.manualError, 'error');
        this.selected = null;
        this.onChange(null);
        return;
      }
      this.manualError = null;
      const place: SelectedPlace = {
        name: 'Coordinate personalizzate',
        lat, lng, tz,
      };
      this.selected = place;
      // 0.8.1 (QA F10): a real zone that cannot be the zone of these coordinates (Napoli with
      // America/New_York) moves every position by hours; say so, without refusing it
      if (zoneFarFromLongitude(tz, lng)) {
        this.setStatus(`Attenzione: il fuso orario ${tz} è lontano da queste coordinate. `
          + 'Controlla che sia il fuso del luogo di nascita: se è sbagliato, tutte le posizioni cambiano.', 'warn');
      } else {
        this.setStatus(`✓ ${lat.toFixed(4)}°, ${lng.toFixed(4)}° (${tz})`, 'ok');
      }
      this.onChange(place);
    }
  }

  private setStatus(text: string, kind: 'idle' | 'ok' | 'warn' | 'error'): void {
    this.status.textContent = text;
    this.status.dataset.kind = kind;
  }
}

/** Italian message for a manual coordinate that is missing, unreadable or out of
 * range, or null when it is fine. */
function manualProblem(
  input: HTMLInputElement, value: number, min: number, max: number, what: string, range: string,
): string | null {
  if (input.validity.badInput) return `${what} non è un numero valido.`;
  if (input.value.trim() === '' || !Number.isFinite(value)) return `Manca ${what.toLowerCase()}: un numero ${range}.`;
  if (value < min || value > max) return `${what} deve essere ${range}: hai scritto ${input.value}.`;
  return null;
}

function manualNumberInput(label: string, placeholder: string): HTMLInputElement {
  const wrap = createEl('label', { class: 'amata-tn-place__manual-field' });
  const span = createEl('span');
  span.textContent = label;
  wrap.appendChild(span);
  const input = createEl('input', {
    type: 'number',
    step: 'any',
    placeholder,
    class: 'amata-tn-place__manual-input',
  }) as HTMLInputElement;
  wrap.appendChild(input);
  return input;
}

function manualTzInput(label: string, placeholder: string): HTMLInputElement {
  const wrap = createEl('label', { class: 'amata-tn-place__manual-field' });
  const span = createEl('span');
  span.textContent = label;
  wrap.appendChild(span);
  const input = createEl('input', {
    type: 'text',
    placeholder,
    class: 'amata-tn-place__manual-input',
    autocomplete: 'off',
    spellcheck: 'false',
  }) as HTMLInputElement;
  wrap.appendChild(input);
  return input;
}

function createEl(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'hidden' && v === 'hidden') node.setAttribute('hidden', '');
    else node.setAttribute(k, v);
  }
  return node;
}

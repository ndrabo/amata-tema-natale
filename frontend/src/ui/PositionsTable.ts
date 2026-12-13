import type { AsteroidPosition, Chart, Position } from '../calc/types';
import { bodyMeta } from '../data/planets';
import { signMeta } from '../data/signs';
import { resolvePlacement, hasAny, type LinkRule } from '../data/links';
import { textGlyph } from '../data/format';

export function renderPositionsTable(chart: Chart, rules: readonly LinkRule[] = []): HTMLElement {
  const table = el('table', { class: 'amata-tn-table' });
  const withLinks = rules.length > 0;

  const thead = el('thead');
  const labels = ['Pianeta', 'Segno', 'Grado', 'Casa', 'Moto'];
  if (withLinks) labels.push('Approfondisci');
  thead.appendChild(headerRow(labels));
  table.appendChild(thead);

  const tbody = el('tbody');
  for (const position of chart.positions) {
    tbody.appendChild(positionRow(position, withLinks ? rules : null));
  }
  table.appendChild(tbody);

  // 0.7.0: the asteroids (thirteen since 0.7.2), always all of them, in their own block of the same table
  if (chart.asteroids.length) {
    const ast = el('tbody', { class: 'amata-tn-table__asteroids' });
    const head = el('tr', { class: 'amata-tn-table__group' });
    const th = el('th', { colspan: `${labels.length}`, scope: 'colgroup' });
    th.textContent = 'Asteroidi';
    head.appendChild(th);
    ast.appendChild(head);
    for (const a of chart.asteroids) ast.appendChild(asteroidRow(a, labels.length));
    table.appendChild(ast);
  }

  return table;
}

/** An asteroid's row: as a planet's, without links; "non disponibile" when Swiss Ephemeris
 * has no position for it (outside its file's years, or the file did not load). */
function asteroidRow(a: AsteroidPosition, columns: number): HTMLElement {
  const meta = bodyMeta(a.body);
  if (!a.position) {
    const tr = el('tr', { 'data-body': a.body, class: 'amata-tn-table__unavailable' });
    const td = el('td');
    td.appendChild(cellPlanet(meta.nameIt, meta.symbol, meta.category));
    tr.appendChild(td);
    const msg = el('td', { colspan: `${columns - 1}`, class: 'amata-tn-table__na' });
    // round 4 (owner): one plain line whatever the reason (the reason stays in the data: a.unavailable)
    msg.textContent = 'Non disponibile al momento.';
    tr.appendChild(msg);
    return tr;
  }
  const p = a.position;
  const sign = signMeta(p.sign);
  const cells: (string | HTMLElement)[] = [
    cellPlanet(meta.nameIt, meta.symbol, meta.category, p.retrograde),
    cellSign(sign.nameIt, sign.symbol),
    formatDegree(p.signDegree),
    `${p.house}`,
    p.retrograde ? 'Retrogrado' : 'Diretto',
  ];
  while (cells.length < columns) cells.push('—');
  const tr = row(cells);
  tr.setAttribute('data-body', a.body);
  return tr;
}

function positionRow(position: Position, rules: readonly LinkRule[] | null): HTMLElement {
  const meta = bodyMeta(position.body);
  const sign = signMeta(position.sign);

  const isAngleOrDerived = position.body === 'asc' || position.body === 'mc' || position.body === 'vertex'
    || position.body === 'part_of_fortune' || position.body === 'south_node';
  const motion = isAngleOrDerived
    ? '—'
    : position.retrograde ? 'Retrogrado' : 'Diretto';

  const cells: (string | HTMLElement)[] = [
    cellPlanet(meta.nameIt, meta.symbol, meta.category, position.retrograde && !isAngleOrDerived),
    cellSign(sign.nameIt, sign.symbol),
    formatDegree(position.signDegree),
    `${position.house}`,
    motion,
  ];

  if (rules) {
    cells.push(cellLinks(position, rules));
  }

  return row(cells);
}

/** Compact per-row links. The full invitations live in the Approfondimenti cards. */
function cellLinks(position: Position, rules: readonly LinkRule[]): HTMLElement {
  const wrap = el('span', { class: 'amata-tn-table__links' });
  const links = resolvePlacement(rules, position.body, position.sign, position.house);
  if (!hasAny(links)) {
    wrap.textContent = '—';
    return wrap;
  }
  if (links.sign) wrap.appendChild(miniLink(links.sign.url, 'segno', links.sign.label));
  if (links.house) wrap.appendChild(miniLink(links.house.url, 'casa', links.house.label));
  return wrap;
}

function miniLink(url: string, text: string, title: string): HTMLElement {
  // New tab: the visitor is mid-way through reading their own chart, and navigating
  // away loses it — the birth data lives only in this page's state.
  const a = el('a', {
    class: 'amata-tn-table__link',
    href: url,
    title,
    target: '_blank',
    rel: 'noopener noreferrer',
  });
  a.textContent = text;
  return a;
}

function formatDegree(decimalDegree: number): string {
  let totalSeconds = Math.round(decimalDegree * 3600);
  let sec = totalSeconds % 60;
  let totalMinutes = Math.floor(totalSeconds / 60);
  let min = totalMinutes % 60;
  let deg = Math.floor(totalMinutes / 60);
  if (sec === 60) { sec = 0; min++; }
  if (min === 60) { min = 0; deg++; }
  // 0.6.0: a point at 29°59′59.6″ rounded up to "30°" used to print "0° 00′ 00″" beside
  // the sign it is still in — the wrong END of that sign. Clamp to the last second.
  if (deg >= 30) { deg = 29; min = 59; sec = 59; }
  return `${deg}° ${pad2(min)}′ ${pad2(sec)}″`;
}

const pad2 = (n: number): string => n.toString().padStart(2, '0');

function headerRow(labels: readonly string[]): HTMLElement {
  const tr = el('tr');
  for (const label of labels) {
    const th = el('th');
    th.textContent = label;
    tr.appendChild(th);
  }
  return tr;
}

function row(cells: readonly (string | HTMLElement)[]): HTMLElement {
  const tr = el('tr');
  for (const cell of cells) {
    const td = el('td');
    if (typeof cell === 'string') td.textContent = cell;
    else td.appendChild(cell);
    tr.appendChild(td);
  }
  return tr;
}

function cellPlanet(name: string, symbol: string, category: string, retrograde = false): HTMLElement {
  const wrap = el('span', { class: `amata-tn-table__planet amata-tn-table__planet--${category}` });
  const glyph = el('span', { class: 'amata-tn-table__glyph' });
  glyph.textContent = textGlyph(symbol); // 0.6.1: never an emoji image (#3133)
  wrap.appendChild(glyph);
  // 0.5.0 (Amata, point 5): a plain "R" right beside the glyph, as on the wheel —
  // replaces the ℞ that used to trail the planet's name.
  if (retrograde) {
    const rx = el('span', { class: 'amata-tn-table__retro', title: 'Retrogrado', 'aria-label': 'retrogrado' });
    rx.textContent = 'R';
    wrap.appendChild(rx);
  }
  const label = el('span');
  label.textContent = name;
  wrap.appendChild(label);
  return wrap;
}

function cellSign(name: string, symbol: string): HTMLElement {
  const wrap = el('span', { class: 'amata-tn-table__sign' });
  const glyph = el('span', { class: 'amata-tn-table__glyph' });
  glyph.textContent = textGlyph(symbol); // 0.6.1: never an emoji image (#3133)
  const label = el('span');
  label.textContent = name;
  wrap.appendChild(glyph);
  wrap.appendChild(label);
  return wrap;
}

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}

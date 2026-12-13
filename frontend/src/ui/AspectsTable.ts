import type { Chart, Aspect } from '../calc/types';
import { bodyMeta } from '../data/planets';
import { aspectMeta } from '../data/aspects';
import { textGlyph } from '../data/format';
import { scrollFrame } from './scroll-hint';

export function renderAspectsTable(chart: Chart): HTMLElement {
  const wrap = el('section', { class: 'amata-tn-aspects' });

  const heading = el('h3', { class: 'amata-tn-aspects__heading' });
  heading.textContent = 'Aspetti';
  wrap.appendChild(heading);

  if (chart.aspects.length === 0) {
    const empty = el('p', { class: 'amata-tn-aspects__empty' });
    empty.textContent = 'Nessun aspetto significativo nelle tolleranze configurate.';
    wrap.appendChild(empty);
    return wrap;
  }

  const table = el('table', { class: 'amata-tn-table amata-tn-aspects__table' });
  const thead = el('thead');
  thead.appendChild(headerRow(['Pianeta', 'Aspetto', 'Pianeta', 'Orbita']));
  table.appendChild(thead);

  // chart.aspects arrives grouped by planet in astro-seek order (orderAspectsByPlanet).
  // The first row of each planet's group carries a stronger rule so the groups read
  // as blocks; the planet stays named on every row so a row still reads on its own.
  const tbody = el('tbody');
  let previous: string | null = null;
  for (const aspect of chart.aspects) {
    const row = aspectRow(aspect);
    row.setAttribute('data-group', aspect.body1);
    if (previous !== null && aspect.body1 !== previous) row.classList.add('amata-tn-aspects__group-start');
    previous = aspect.body1;
    tbody.appendChild(row);
  }
  table.appendChild(tbody);
  // 0.7.0: the asteroids' aspects to the natal planets, points and angles, in their own
  // block, grouped by asteroid (Chiron's treatment: in the table, never a line on the wheel)
  if (chart.asteroidAspects.length) {
    const ast = el('tbody', { class: 'amata-tn-aspects__asteroids' });
    const head = el('tr', { class: 'amata-tn-table__group' });
    const th = el('th', { colspan: '4', scope: 'colgroup' });
    th.textContent = 'Aspetti degli asteroidi';
    head.appendChild(th);
    ast.appendChild(head);
    let prev: string | null = null;
    for (const aspect of chart.asteroidAspects) {
      const row = aspectRow(aspect);
      row.setAttribute('data-group', aspect.body1);
      if (prev !== null && aspect.body1 !== prev) row.classList.add('amata-tn-aspects__group-start');
      prev = aspect.body1;
      ast.appendChild(row);
    }
    table.appendChild(ast);
  }
  // 0.6.0 (#2563): scrolls inside its own frame, with a visible hint on phones
  wrap.appendChild(scrollFrame(table, 'Tabella degli aspetti, scorrevole di lato'));

  return wrap;
}

function aspectRow(aspect: Aspect): HTMLElement {
  const a = bodyMeta(aspect.body1);
  const b = bodyMeta(aspect.body2);
  const meta = aspectMeta(aspect.type);

  const tr = el('tr');
  tr.appendChild(planetCell(a.nameIt, a.symbol, a.category));
  tr.appendChild(aspectCell(meta.symbol, meta.nameIt, aspect.type));
  tr.appendChild(planetCell(b.nameIt, b.symbol, b.category));
  tr.appendChild(orbCell(aspect.orb, aspect.applying));
  return tr;
}

function planetCell(name: string, symbol: string, category: string): HTMLElement {
  const td = el('td');
  const wrap = el('span', { class: `amata-tn-table__planet amata-tn-table__planet--${category}` });
  const glyph = el('span', { class: 'amata-tn-table__glyph' });
  glyph.textContent = textGlyph(symbol); // 0.6.1 (#3133)
  const label = el('span');
  label.textContent = name;
  wrap.appendChild(glyph);
  wrap.appendChild(label);
  td.appendChild(wrap);
  return td;
}

function aspectCell(symbol: string, name: string, type: string): HTMLElement {
  const td = el('td');
  const wrap = el('span', { class: `amata-tn-aspects__cell amata-tn-aspects__cell--${type}` });
  const glyph = el('span', { class: 'amata-tn-aspects__glyph' });
  glyph.textContent = symbol;
  const label = el('span', { class: 'amata-tn-aspects__name' });
  label.textContent = name;
  wrap.appendChild(glyph);
  wrap.appendChild(label);
  td.appendChild(wrap);
  return td;
}

function orbCell(orb: number, applying: boolean): HTMLElement {
  const td = el('td', { class: 'amata-tn-aspects__orb' });
  const deg = Math.floor(orb);
  const min = Math.round((orb - deg) * 60);
  const carried = min === 60 ? { deg: deg + 1, min: 0 } : { deg, min };
  const value = el('span');
  value.textContent = `${carried.deg}° ${String(carried.min).padStart(2, '0')}′`;
  td.appendChild(value);
  const direction = el('span', { class: 'amata-tn-aspects__direction' });
  direction.textContent = applying ? ' ↗' : ' ↘';
  direction.title = applying ? 'In avvicinamento' : 'In separazione';
  td.appendChild(direction);
  return td;
}

function headerRow(labels: readonly string[]): HTMLElement {
  const tr = el('tr');
  for (const label of labels) {
    const th = el('th');
    th.textContent = label;
    tr.appendChild(th);
  }
  return tr;
}

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

import type { TransitSet } from '../calc/types';
import { bodyMeta } from '../data/planets';
import { signMeta } from '../data/signs';
import { formatDegreeMinute, textGlyph } from '../data/format';

/**
 * 0.7.0 — the transits as a list (Amata, point 3): three columns so it reads on a phone
 * without scrolling — the planet (with its R), where it is (sign and degree to the minute),
 * and the NATAL house it is passing through.
 */
export function renderTransitsTable(t: TransitSet, note: string): HTMLElement {
  const wrap = el('section', { class: 'amata-tn-transits' });
  const heading = el('h3', { class: 'amata-tn-transits__heading' });
  heading.textContent = 'Transiti';
  wrap.appendChild(heading);
  const caption = el('p', { class: 'amata-tn-transits__note' });
  caption.textContent = note;
  wrap.appendChild(caption);

  const table = el('table', { class: 'amata-tn-table amata-tn-transits__table' });
  const thead = el('thead');
  const tr = el('tr');
  for (const label of ['Pianeta', 'Posizione', 'Casa natale']) {
    const th = el('th', { scope: 'col' });
    th.textContent = label;
    tr.appendChild(th);
  }
  thead.appendChild(tr);
  table.appendChild(thead);

  const tbody = el('tbody');
  for (const p of t.positions) {
    const meta = bodyMeta(p.body);
    const sign = signMeta(p.sign);
    const row = el('tr', { 'data-body': p.body });

    const c1 = el('td');
    const planet = el('span', { class: `amata-tn-table__planet amata-tn-table__planet--${meta.category} amata-tn-table__planet--transit` });
    const g = el('span', { class: 'amata-tn-table__glyph' });
    g.textContent = textGlyph(meta.symbol);
    planet.appendChild(g);
    if (p.retrograde) {
      const rx = el('span', { class: 'amata-tn-table__retro', title: 'Retrogrado', 'aria-label': 'retrogrado' });
      rx.textContent = 'R';
      planet.appendChild(rx);
    }
    const name = el('span');
    name.textContent = meta.nameIt;
    planet.appendChild(name);
    c1.appendChild(planet);

    const c2 = el('td');
    const pos = el('span', { class: 'amata-tn-table__sign' });
    const sg = el('span', { class: 'amata-tn-table__glyph' });
    sg.textContent = textGlyph(sign.symbol);
    const sl = el('span');
    // the degree never breaks across two lines ("1°" / "25′"): a no-break space inside it
    sl.textContent = `${sign.nameIt} ${formatDegreeMinute(p.signDegree).replace(' ', String.fromCharCode(160))}`;
    pos.appendChild(sg);
    pos.appendChild(sl);
    c2.appendChild(pos);

    const c3 = el('td', { class: 'amata-tn-transits__house' });
    c3.textContent = `${p.house}`;

    row.appendChild(c1);
    row.appendChild(c2);
    row.appendChild(c3);
    tbody.appendChild(row);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

import type { Chart } from '../calc/types';
import { computeDistribution, type DistributionEntry } from '../calc/distribution';

export function renderDistributionChart(chart: Chart): HTMLElement {
  const dist = computeDistribution(chart.positions);

  const wrap = el('section', { class: 'amata-tn-dist' });

  const grid = el('div', { class: 'amata-tn-dist__grid' });
  grid.appendChild(panel('Elementi', 'element', dist.elements, dist.total));
  grid.appendChild(panel('Qualità', 'modality', dist.modalities, dist.total));
  wrap.appendChild(grid);

  const note = el('p', { class: 'amata-tn-dist__note' });
  note.textContent =
    'Conteggio su 12 punti: i dieci pianeti da Sole a Plutone più Ascendente e Medio Cielo.';
  wrap.appendChild(note);

  return wrap;
}

function panel(
  heading: string,
  kind: 'element' | 'modality',
  entries: ReadonlyArray<DistributionEntry<string>>,
  total: number,
): HTMLElement {
  const section = el('div', { class: 'amata-tn-dist__panel' });

  const h = el('h4', { class: 'amata-tn-dist__heading' });
  h.textContent = heading;
  section.appendChild(h);

  const max = Math.max(1, ...entries.map((e) => e.count));
  const list = el('div', { class: 'amata-tn-dist__bars' });

  for (const entry of entries) {
    const row = el('div', { class: 'amata-tn-dist__row' });

    const label = el('span', { class: 'amata-tn-dist__label' });
    label.textContent = entry.nameIt;
    row.appendChild(label);

    const track = el('div', { class: 'amata-tn-dist__track' });
    const fill = el('div', {
      class: `amata-tn-dist__fill amata-tn-dist__fill--${kind}-${entry.key}`,
      style: `width: ${(entry.count / max) * 100}%`,
    });
    track.appendChild(fill);
    row.appendChild(track);

    const value = el('span', { class: 'amata-tn-dist__value' });
    value.textContent = `${entry.count}`;
    row.appendChild(value);

    const pct = el('span', { class: 'amata-tn-dist__percent' });
    pct.textContent = total === 0 ? '—' : `${Math.round(entry.percent)}%`;
    row.appendChild(pct);

    list.appendChild(row);
  }

  section.appendChild(list);
  return section;
}

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

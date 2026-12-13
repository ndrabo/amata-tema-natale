import type { Chart, FixedStarAspect, FixedStarPosition } from '../calc/types';
import { bodyMeta } from '../data/planets';
import { signMeta } from '../data/signs';
import { aspectMeta } from '../data/aspects';
import { textGlyph } from '../data/format';
import { scrollFrame } from './scroll-hint';
import type { StarArticle } from '../data/conjunctions';
import '../theme/conjunctions.css';

/**
 * @param articles 0.8.9 (task 3786): each star's article (AmataTemaNatale.stars); a star listed there links to it,
 *                 a star without one (Zosma) stays plain text. Optional: no map = no links, as in 0.8.8.
 */
export function renderFixedStarAspectsTable(
  chart: Chart,
  articles: ReadonlyMap<string, StarArticle> = new Map(),
): HTMLElement {
  const wrap = el('section', { class: 'amata-tn-stars' });

  const heading = el('h3', { class: 'amata-tn-stars__heading' });
  heading.textContent = 'Congiunzioni con Stelle Fisse';
  wrap.appendChild(heading);

  const subtitle = el('p', { class: 'amata-tn-stars__subtitle' });
  subtitle.textContent = 'Solo congiunzioni strette (≤ 1°) tra le Stelle Fisse e i Pianeti / Cardini.';
  wrap.appendChild(subtitle);

  if (chart.fixedStarAspects.length === 0) {
    const empty = el('p', { class: 'amata-tn-stars__empty' });
    empty.textContent = 'Nessuna congiunzione con Stelle Fisse entro l\'orbita di 1°.';
    wrap.appendChild(empty);
    return wrap;
  }

  const starById = new Map<string, FixedStarPosition>();
  for (const s of chart.fixedStars) starById.set(s.name, s);

  const table = el('table', { class: 'amata-tn-table amata-tn-stars__table' });
  const thead = el('thead');
  thead.appendChild(headerRow(['Stella Fissa', 'Posizione', 'Aspetto', 'Pianeta/Cardine', 'Orbita']));
  table.appendChild(thead);

  const tbody = el('tbody');
  for (const aspect of chart.fixedStarAspects) {
    const star = starById.get(aspect.star);
    if (!star) continue;
    tbody.appendChild(aspectRow(aspect, star, articles.get(star.name)));
  }
  table.appendChild(tbody);
  // 0.6.0 (#2563): scrolls inside its own frame, with a visible hint on phones
  wrap.appendChild(scrollFrame(table, 'Tabella delle stelle fisse, scorrevole di lato'));

  return wrap;
}

function aspectRow(aspect: FixedStarAspect, star: FixedStarPosition, article?: StarArticle): HTMLElement {
  const body = bodyMeta(aspect.body);
  const meta = aspectMeta(aspect.type);
  const sign = signMeta(star.sign);

  const tr = el('tr');
  tr.appendChild(starCell(star, article));
  tr.appendChild(positionCell(star, sign));
  tr.appendChild(aspectCell(meta.symbol, meta.nameIt, aspect.type));
  tr.appendChild(planetCell(body.nameIt, body.symbol, body.category));
  tr.appendChild(orbCell(aspect.orb));
  return tr;
}

function starCell(star: FixedStarPosition, article?: StarArticle): HTMLElement {
  const td = el('td');
  const wrap = el('div', { class: `amata-tn-stars__star amata-tn-stars__star--${star.category}` });
  const name = el('span', { class: 'amata-tn-stars__name' });
  if (article) {
    // new tab, as every other article link of the calculator: leaving the page loses the chart
    const a = el('a', {
      class: 'amata-tn-stars__link',
      href: article.url,
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    if (article.title) a.setAttribute('title', article.title);
    a.textContent = star.nameIt;
    name.appendChild(a);
  } else {
    name.textContent = star.nameIt;
  }
  wrap.appendChild(name);
  if (star.note) {
    const note = el('span', { class: 'amata-tn-stars__note' });
    note.textContent = star.note;
    wrap.appendChild(note);
  }
  td.appendChild(wrap);
  return td;
}

function positionCell(star: FixedStarPosition, sign: ReturnType<typeof signMeta>): HTMLElement {
  const td = el('td');
  const wrap = el('span', { class: 'amata-tn-stars__position' });
  const text = el('span');
  text.textContent = formatDegree(star.signDegree);
  const glyph = el('span', { class: `amata-tn-table__glyph amata-tn-stars__sign-glyph amata-tn-stars__sign-glyph--${sign.element}` });
  glyph.textContent = textGlyph(sign.symbol); // 0.6.1 (#3133)
  wrap.appendChild(text);
  wrap.appendChild(glyph);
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

function orbCell(orb: number): HTMLElement {
  const td = el('td', { class: 'amata-tn-aspects__orb' });
  const deg = Math.floor(orb);
  const min = Math.round((orb - deg) * 60);
  const carriedDeg = min === 60 ? deg + 1 : deg;
  const carriedMin = min === 60 ? 0 : min;
  td.textContent = `${carriedDeg}° ${String(carriedMin).padStart(2, '0')}′`;
  return td;
}

function formatDegree(decimalDegree: number): string {
  let totalSeconds = Math.round(decimalDegree * 3600);
  let sec = totalSeconds % 60;
  let totalMinutes = Math.floor(totalSeconds / 60);
  let min = totalMinutes % 60;
  let deg = Math.floor(totalMinutes / 60);
  if (sec === 60) { sec = 0; min++; }
  if (min === 60) { min = 0; deg++; }
  if (deg === 30) { deg = 0; }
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

function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

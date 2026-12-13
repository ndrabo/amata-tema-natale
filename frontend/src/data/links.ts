import type { BodyKey, SignKey } from '../calc/types';

/**
 * Approfondimenti — resolve a chart placement to the article(s) that discuss it.
 *
 * The compact shape matches what the plugin localises (class-links.php):
 *   p = planet key, s = sign key, h = house 1-12, u = url, l = label.
 * Any of p/s/h may be absent, meaning "any".
 *
 * 0.8.9 (task 3786): c = conjunction target (asc dc mc ic sun … pluto) and f = fixed star (Swiss Ephemeris
 * name). A rule with `c` is a CONJUNCTION reading ("Cerere congiunta all’Ascendente"): it is resolved by
 * data/conjunctions.ts from the chart's real contacts and never fills a sign or house slot here.
 */
export interface LinkRule {
  p?: string;
  s?: string;
  h?: number;
  u: string;
  l?: string;
  c?: string;
  f?: string;
}

export interface ResolvedLink {
  url: string;
  label: string;
}

export interface PlacementLinks {
  sign?: ResolvedLink;
  house?: ResolvedLink;
}

/**
 * Which slot a rule can fill.
 *
 * Amata writes one article per planet per AXIS — "Mercurio nei segni" and
 * "Mercurio nelle case" are separate pieces, and she argues explicitly against
 * collapsing the two ("Luna in Prima Casa non significa Luna in Ariete"). So a
 * chart row normally resolves twice rather than picking a single winner.
 *
 * A rule constrained by sign belongs to the sign slot, one constrained by house
 * to the house slot, and one constrained by neither can fall into either — which
 * is how a whole-article link with no anchor still works.
 *
 * A rule that pins BOTH sign and house is different in kind: it is an article
 * about that exact placement, so it supersedes the two per-axis links instead of
 * sitting beside them. Nothing in the current table does this — it is the shape a
 * future "Mercurio in Gemelli in Quarta Casa" piece would take, and the reason the
 * admin screen offers all three dropdowns at once.
 */
function slotOf(rule: LinkRule): 'placement' | 'sign' | 'house' | 'generic' {
  if (rule.s && rule.h) return 'placement';
  if (rule.s) return 'sign';
  if (rule.h) return 'house';
  return 'generic';
}

function matches(rule: LinkRule, planet: BodyKey, sign: SignKey, house: number): boolean {
  // 0.8.9: a conjunction reading (or a star's) is not about a sign or a house: without this, an asteroid's
  // reading with no sign and no house would look "generic" and land on every placement of that key.
  if (rule.c || rule.f) return false;
  if (rule.p && rule.p !== planet) return false;
  if (rule.s && rule.s !== sign) return false;
  if (rule.h && rule.h !== house) return false;
  return true;
}

/** More constraints satisfied = more specific = wins. */
function specificity(rule: LinkRule): number {
  return (rule.p ? 4 : 0) + (rule.s ? 2 : 0) + (rule.h ? 1 : 0);
}

export function resolvePlacement(
  rules: readonly LinkRule[],
  planet: BodyKey,
  sign: SignKey,
  house: number,
): PlacementLinks {
  let bestPlacement: LinkRule | undefined;
  let bestSign: LinkRule | undefined;
  let bestHouse: LinkRule | undefined;

  for (const rule of rules) {
    if (!rule || typeof rule.u !== 'string' || !rule.u) continue;
    if (!isSafeUrl(rule.u)) continue;
    if (!matches(rule, planet, sign, house)) continue;

    const slot = slotOf(rule);
    const score = specificity(rule);

    if (slot === 'placement') {
      if (!bestPlacement || score > specificity(bestPlacement)) bestPlacement = rule;
      continue;
    }
    if (slot === 'sign' || slot === 'generic') {
      if (!bestSign || score > specificity(bestSign)) bestSign = rule;
    }
    if (slot === 'house' || slot === 'generic') {
      if (!bestHouse || score > specificity(bestHouse)) bestHouse = rule;
    }
  }

  // An article written about this exact sign-and-house placement answers the whole
  // row; the two per-axis links would only dilute it.
  if (bestPlacement) {
    return { sign: { url: bestPlacement.u, label: bestPlacement.l || 'Approfondisci' } };
  }

  const out: PlacementLinks = {};
  if (bestSign) out.sign = { url: bestSign.u, label: bestSign.l || 'Approfondisci' };
  // A generic rule can win both slots; showing the same article twice is noise.
  if (bestHouse && bestHouse.u !== bestSign?.u) {
    out.house = { url: bestHouse.u, label: bestHouse.l || 'Approfondisci' };
  }
  return out;
}

export function hasAny(links: PlacementLinks): boolean {
  return Boolean(links.sign || links.house);
}

/**
 * Only http(s) destinations are ever turned into an anchor.
 *
 * PHP already enforces this on the way in (Links::sanitize uses esc_url_raw with a
 * scheme allowlist), so this is belt-and-braces: these urls end up in an href, and a
 * javascript: or data: value that ever reached the option — through a direct database
 * edit, a migration, another plugin — would execute on click. Cheap to re-check here,
 * and it keeps the guarantee local to the code that builds the link.
 */
export function isSafeUrl(url: string): boolean {
  const v = url.trim();
  if (v.startsWith('/') || v.startsWith('#')) return true;
  return /^https?:\/\//i.test(v);
}

/** Read the table the plugin localised, tolerating its absence entirely. */
export function readRules(): LinkRule[] {
  const g = (globalThis as Record<string, any>).AmataTemaNatale;
  const raw = g && g.links;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (r): r is LinkRule =>
      !!r && typeof r.u === 'string' && r.u.length > 0 && isSafeUrl(r.u),
  );
}

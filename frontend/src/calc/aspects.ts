import type { Position, Aspect, BodyKey } from './types';
import { ASPECTS } from '../data/aspects';
import { bodyMeta } from '../data/planets';

const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;

function angularDistance(a: number, b: number): number {
  const d = Math.abs(norm360(a - b));
  return d > 180 ? 360 - d : d;
}

export interface AspectComputeOptions {
  includeMinor: boolean;
  /** Bodies to consider in pairs. Defaults to all positions provided. */
  bodies?: readonly BodyKey[];
  /** Override the default orb for a given aspect type. */
  orbOverrides?: Partial<Record<string, number>>;
}

export function computeAspects(
  positions: readonly Position[],
  options: AspectComputeOptions = { includeMinor: false },
): Aspect[] {
  const bodySet = options.bodies ? new Set(options.bodies) : null;
  const positionsByBody = new Map<BodyKey, Position>(
    positions.map((p) => [p.body, p]),
  );
  const subjects = positions.filter((p) => !bodySet || bodySet.has(p.body));

  const aspects: Aspect[] = [];

  for (let i = 0; i < subjects.length; i++) {
    for (let j = i + 1; j < subjects.length; j++) {
      const p1 = subjects[i]!;
      const p2 = subjects[j]!;
      const separation = angularDistance(p1.longitude, p2.longitude);

      for (const aspect of ASPECTS) {
        if (!aspect.major && !options.includeMinor) continue;
        const orbAllowed = options.orbOverrides?.[aspect.key] ?? aspect.defaultOrb;
        const orb = Math.abs(separation - aspect.angle);
        if (orb <= orbAllowed) {
          aspects.push({
            body1: p1.body,
            body2: p2.body,
            type: aspect.key,
            exactAngle: aspect.angle,
            actualAngle: separation,
            orb,
            applying: isApplying(p1, p2, aspect.angle),
          });
          break; // one aspect per pair (the tightest)
        }
      }
    }
  }

  void positionsByBody;
  return aspects.sort((a, b) => a.orb - b.orb);
}

/**
 * Astro-seek's aspect order (Amata, point 9): grouped by planet — every aspect of the
 * Sun, then the Moon's, Mercury's … Pluto's, then the other points (Chiron, Lilith,
 * Node, Part of Fortune, Vertex, AC, MC) — and inside a group in planet order.
 *
 * Each pair is first written with the earlier body (BODIES `order`) as body1, so an
 * aspect lands in exactly one group: Sun–Mars sits under the Sun, never under Mars.
 * Swapping the two bodies is safe: `applying` is symmetric in the pair.
 */
export function orderAspectsByPlanet(aspects: readonly Aspect[]): Aspect[] {
  const rank = (b: BodyKey): number => bodyMeta(b).order;
  return aspects
    .map((a) => (rank(a.body1) <= rank(a.body2) ? { ...a } : { ...a, body1: a.body2, body2: a.body1 }))
    .sort((a, b) => rank(a.body1) - rank(b.body1) || rank(a.body2) - rank(b.body2));
}

/**
 * Applying = the orb is shrinking right now; separating = it is growing.
 *
 * 0.5.1 (QA F7): 0.4.x/0.5.0 asked whether the separation from 0° was
 * shrinking, which is the right question only for a conjunction (17 of 47 arrows were
 * wrong on the test chart). For every aspect the question is whether
 * |separation − exact angle| is shrinking: the Sun at 82° opposite Neptune at 268°
 * (separation 174.3°) is APPLYING, because the Sun's motion widens the gap toward 180°
 * even though it "moves away" from 0°.
 *
 * With s = the signed separation p2 − p1 folded into (−180°, 180°]:
 *   d|s|/dt   = sign(s) · (v2 − v1)
 *   d(orb)/dt = sign(|s| − exact) · d|s|/dt
 * Applying when d(orb)/dt < 0. Speeds are longitude speeds in °/day; the angles and
 * derived points carry their real rate of change (see engine.ts). Symmetric in the
 * pair, so swapping body1/body2 never flips it. An aspect exact to the last digit
 * has no direction and reads as separating. Exported for the test suite.
 */
export function isApplying(p1: Position, p2: Position, exactAngle: number): boolean {
  let s = norm360(p2.longitude - p1.longitude);
  if (s > 180) s -= 360;
  const rate = Math.sign(s) * (p2.speed - p1.speed);
  const side = Math.sign(Math.abs(s) - exactAngle);
  if (side === 0 || rate === 0) return false;
  return side * rate < 0;
}

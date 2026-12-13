import type { SignKey } from '../calc/types';
import { signMeta } from '../data/signs';
import { SIGN_SLUG_IT } from '../data/format';

/**
 * Share under the ascendant result (0.6.0, scope added by owner 2026-11-20).
 *
 * Two fixed cards per Ascendant sign, shipped with the plugin, with no birth data on
 * them: a STORY card (1080 × 1920) and a FEED card (1080 × 1350, cut from the story's
 * middle). Nothing is fetched until the visitor taps; then only that sign's card,
 * from this site.
 *
 *  - Where the browser can share FILES (phones: Android Chrome, iOS Safari 15+):
 *    "Condividi il tuo Ascendente" opens the system share sheet with the STORY card, a
 *    short text and the page's address — Instagram and WhatsApp stories take it from
 *    there; "Salva l'immagine" saves the FEED card.
 *  - Anywhere else (desktop, older browsers): "Scarica l'immagine" saves the FEED card
 *    and "Copia il link" copies the page's address.
 *
 * No third-party script, no tracking pixel: the only request is the card, on this site.
 */

export interface ShareCard {
  story?: string;
  feed?: string;
}

export interface ShareConfig {
  enabled?: boolean;
  /** "{segno}" = the sign's name */
  text?: string;
  /** address to share; '' = this page (origin + path, never a query string) */
  url?: string;
  /** the cards per sign, same-origin urls (the plugin's assets/share/ by default) */
  images?: Partial<Record<SignKey, ShareCard>>;
}

export const DEFAULT_SHARE_TEXT = 'Il mio Ascendente è in {segno}. Scopri il tuo:';
/** Largest card accepted (the spec is 400 KB; this only guards against a wrong file). */
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = ['image/png', 'image/jpeg'];

/** Same-origin http(s) url, resolved, or null. */
export function sameOriginUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim(), window.location.href);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin === window.location.origin ? u.href : null;
  } catch {
    return null;
  }
}

/** The address to share: the configured one if http(s), else this page without query
 * or fragment. */
export function sharePageUrl(cfg: ShareConfig): string {
  const raw = typeof cfg.url === 'string' ? cfg.url.trim() : '';
  if (raw) {
    try {
      const u = new URL(raw, window.location.href);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
    } catch { /* fall through */ }
  }
  return `${window.location.origin}${window.location.pathname}`;
}

export function shareText(cfg: ShareConfig, sign: SignKey): string {
  const t = (typeof cfg.text === 'string' && cfg.text.trim()) ? cfg.text.trim() : DEFAULT_SHARE_TEXT;
  return t.replace(/\{segno\}/g, signMeta(sign).nameIt);
}

type Nav = Navigator & { canShare?: (d: ShareData) => boolean };

/** Can this browser share an image FILE? Asked with an empty probe file, so nothing is
 * downloaded to find out. */
export function canShareFiles(): boolean {
  const nav = navigator as Nav;
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function' || typeof File !== 'function') return false;
  try {
    return nav.canShare({ files: [new File([new Uint8Array(0)], 'probe.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

export function renderShare(sign: SignKey, cfg: ShareConfig): HTMLElement | null {
  if (cfg.enabled === false) return null;
  const card = cfg.images?.[sign] ?? {};
  const storyUrl = sameOriginUrl(card.story);
  const feedUrl = sameOriginUrl(card.feed);
  const pageUrl = sharePageUrl(cfg);
  const text = shareText(cfg, sign);
  const slug = SIGN_SLUG_IT[sign] ?? sign;
  const phone = canShareFiles();

  const wrap = document.createElement('div');
  wrap.className = 'amata-tn-share';
  wrap.setAttribute('data-sign', sign);
  wrap.setAttribute('data-mode', phone ? 'share' : 'download');

  const row = document.createElement('div');
  row.className = 'amata-tn-share__row';
  wrap.appendChild(row);

  const status = document.createElement('p');
  status.className = 'amata-tn-share__status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  wrap.appendChild(status);
  const say = (msg: string): void => { status.textContent = msg; };

  const cache = new Map<string, File>();
  const load = async (url: string | null, kind: 'story' | 'feed'): Promise<File | null> => {
    if (!url) return null;
    const hit = cache.get(url);
    if (hit) return hit;
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const type = (blob.type || '').split(';')[0]!.trim().toLowerCase();
    if (!TYPES.includes(type) || blob.size === 0 || blob.size > MAX_BYTES) throw new Error(`unexpected image (${type}, ${blob.size} bytes)`);
    const file = new File([blob], `ascendente-${slug}-${kind}.${type === 'image/jpeg' ? 'jpg' : 'png'}`, { type });
    cache.set(url, file);
    return file;
  };

  const button = (cls: string, label: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `amata-tn-share__button ${cls}`;
    b.textContent = label;
    row.appendChild(b);
    return b;
  };

  /** 0.6.1 (#3133): the card did not load — say so plainly and offer the link instead. */
  const LOAD_FAILED = "Non riesco a caricare l'immagine: puoi comunque copiare il link.";
  let copyBtn: HTMLButtonElement | null = null;
  const offerCopy = (): void => {
    say(LOAD_FAILED);
    if (!copyBtn) {
      copyBtn = (wrap.querySelector('.amata-tn-share__copy') as HTMLButtonElement | null) ?? button('amata-tn-share__copy', 'Copia il link');
      if (!copyBtn.dataset.wired) {
        copyBtn.dataset.wired = '1';
        copyBtn.addEventListener('click', () => { void copyLink(pageUrl, wrap, say); });
      }
    }
  };

  /** Save the FEED card: a real download of this site's file. */
  const saveFeed = async (): Promise<void> => {
    let f: File | null = null;
    try {
      if (feedUrl && !cache.has(feedUrl)) say("Preparo l'immagine…");
      f = await load(feedUrl, 'feed');
    } catch (err) {
      console.warn('[amata-tn] share card not loaded:', err);
    }
    if (!f) { offerCopy(); return; }
    const href = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = href;
    a.download = f.name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
    say('Immagine salvata.');
  };

  if (phone) {
    const share = button('amata-tn-share__button--primary', 'Condividi il tuo Ascendente');
    const save = button('amata-tn-share__save', "Salva l'immagine");
    let busy = false;
    share.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      try {
        let f: File | null = null;
        try {
          if (storyUrl && !cache.has(storyUrl)) say("Preparo l'immagine…");
          f = await load(storyUrl, 'story');
        } catch (err) {
          console.warn('[amata-tn] share card not loaded:', err);
        }
        if (!f) { offerCopy(); return; }
        const nav = navigator as Nav;
        const data: ShareData = { files: [f], text: `${text} ${pageUrl}` };
        try {
          await nav.share(data);
          say('');
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'AbortError') {
            say('');
          } else if (name === 'NotAllowedError') {
            // loading the card used up the tap's permission (Safari): the card is ready
            // now, so the next tap shares at once
            share.textContent = 'Condividi ora';
            say('Immagine pronta: tocca di nuovo per condividere.');
          } else {
            say("La condivisione non è riuscita: puoi salvare l'immagine.");
          }
        }
      } finally {
        busy = false;
      }
    });
    save.addEventListener('click', () => { void saveFeed(); });
  } else {
    const dl = button('amata-tn-share__button--primary', "Scarica l'immagine");
    const copy = button('amata-tn-share__copy', 'Copia il link');
    copy.dataset.wired = '1';
    dl.addEventListener('click', () => { void saveFeed(); });
    copy.addEventListener('click', () => { void copyLink(pageUrl, wrap, say); });
  }
  return wrap;
}

async function copyLink(url: string, wrap: HTMLElement, say: (m: string) => void): Promise<void> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      say('Link copiato.');
      return;
    }
  } catch { /* fall through to the manual copy */ }
  // no clipboard access: show the address selected, ready to copy by hand
  let field = wrap.querySelector<HTMLInputElement>('.amata-tn-share__url');
  if (!field) {
    field = document.createElement('input');
    field.type = 'text';
    field.readOnly = true;
    field.className = 'amata-tn-share__url';
    field.setAttribute('aria-label', 'Indirizzo della pagina');
    field.value = url;
    wrap.appendChild(field);
  }
  field.focus();
  field.select();
  say('Copia il link selezionato.');
}

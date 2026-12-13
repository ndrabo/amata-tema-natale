/**
 * Sideways-scroll frame for a wide table (0.6.0, task #2563 — owner picked it on
 * 2026-10-16): on a phone the aspects and fixed-star tables are wider than the
 * screen and the Orbita column — the one that explains the line weights — sat
 * off-screen with nothing saying it was there.
 *
 * The table goes inside its own scrolling frame; above the frame, OUTSIDE it (so it
 * never scrolls away), a visible line says the table scrolls. The line and a soft
 * right-edge fade show only while the table really is wider than its frame, and the
 * line goes once the visitor has scrolled that table. While it overflows the frame
 * is a focusable, labelled region, so a keyboard can scroll it too (WCAG 2.1.1).
 */
export const SCROLL_HINT_TEXT = 'Scorri di lato per vedere tutte le colonne';

export function scrollFrame(content: HTMLElement, label: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'amata-tn-scroll';

  const hint = document.createElement('p');
  hint.className = 'amata-tn-scroll__hint';
  hint.setAttribute('aria-hidden', 'true');
  hint.setAttribute('hidden', '');
  const text = document.createElement('span');
  text.textContent = SCROLL_HINT_TEXT;
  const arrow = document.createElement('span');
  arrow.className = 'amata-tn-scroll__arrow';
  arrow.textContent = '→';
  hint.appendChild(text);
  hint.appendChild(arrow);

  const frame = document.createElement('div');
  frame.className = 'amata-tn-scroll__frame';
  frame.appendChild(content);

  wrap.appendChild(hint);
  wrap.appendChild(frame);

  let scrolled = false;
  const update = (): void => {
    const overflows = frame.scrollWidth - frame.clientWidth > 1;
    const atEnd = frame.scrollLeft + frame.clientWidth >= frame.scrollWidth - 1;
    if (overflows && !scrolled) hint.removeAttribute('hidden');
    else hint.setAttribute('hidden', '');
    wrap.classList.toggle('amata-tn-scroll--more', overflows && !atEnd);
    if (overflows) {
      frame.setAttribute('tabindex', '0');
      frame.setAttribute('role', 'region');
      frame.setAttribute('aria-label', label);
    } else {
      frame.removeAttribute('tabindex');
      frame.removeAttribute('role');
      frame.removeAttribute('aria-label');
    }
  };
  frame.addEventListener('scroll', () => {
    if (frame.scrollLeft > 16) scrolled = true;
    update();
  }, { passive: true });
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!wrap.isConnected) { ro.disconnect(); return; }
      update();
    });
    ro.observe(frame);
    ro.observe(content);
  } else {
    window.addEventListener('resize', update);
  }
  // first measurement once the frame is in the page
  requestAnimationFrame(update);
  return wrap;
}

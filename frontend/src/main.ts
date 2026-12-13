import { mountChartApp, purgeLegacyBirth, type WidgetConfig } from './ui/ChartApp';
import { mountAscendantApp, DEFAULT_ASC_CONFIG, type AscendantConfig } from './ui/AscendantApp';
import '@fontsource/noto-sans-symbols-2/symbols.css';
import './theme/styles.css';

const DEFAULT_CONFIG: WidgetConfig = {
  houseSystem: 'placidus',
  allowHouseSwitch: true,
  cta: null,
  showDeepDive: true,
};

function parseJson(root: HTMLElement): Record<string, unknown> | null {
  const raw = root.getAttribute('data-config');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch (err) {
    console.warn('[amata-tn] invalid data-config, falling back to defaults', err);
    return null;
  }
}

function parseConfig(root: HTMLElement): WidgetConfig {
  const parsed = parseJson(root);
  return parsed ? { ...DEFAULT_CONFIG, ...(parsed as Partial<WidgetConfig>) } : DEFAULT_CONFIG;
}

/** The ascendant widget's config (0.6.0). Every URL in it is re-checked where it
 * becomes a link (AscendantApp), because data-config can also come from an Author's
 * post through kses, not only from the widget. */
function parseAscendantConfig(root: HTMLElement): AscendantConfig {
  const p = parseJson(root);
  if (!p) return DEFAULT_ASC_CONFIG;
  return {
    ...DEFAULT_ASC_CONFIG,
    ...(p as Partial<AscendantConfig>),
    showSunMoon: p.showSunMoon !== false,
  };
}

function mountAll(): void {
  // 0.6.0 (owner, 2026-11-20): the birth data 0.4-0.5.x saved without asking goes on the
  // first load of any calculator page, before anything could read it
  purgeLegacyBirth();
  for (const root of document.querySelectorAll<HTMLElement>('[data-amata-birth-chart]')) {
    if (root.dataset.amataMounted === '1') continue;
    root.dataset.amataMounted = '1';
    mountChartApp(root, parseConfig(root));
  }
  for (const root of document.querySelectorAll<HTMLElement>('[data-amata-ascendant]')) {
    if (root.dataset.amataMounted === '1') continue;
    root.dataset.amataMounted = '1';
    mountAscendantApp(root, parseAscendantConfig(root));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountAll, { once: true });
} else {
  mountAll();
}

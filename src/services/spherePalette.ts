import type { SphereCustomPalette } from '../types/jarvis.ts';

export interface SpherePalettePreset {
  id: string;
  name: string;
  description: string;
  palette: SphereCustomPalette;
}

export const SPHERE_PALETTE_PRESETS: SpherePalettePreset[] = [
  {
    id: 'obsidian-violet',
    name: 'Obsidian Violet',
    description: 'Signature deep purple and silver intelligence core',
    palette: {
      primary: '#7C3AED',
      secondary: '#2E1065',
      highlight: '#E9D5FF',
      core: '#A78BFA',
      orbit: '#C4B5FD',
    },
  },
  {
    id: 'arc-platinum',
    name: 'Silver Hologram',
    description: 'Crisp titanium white with cool steel-blue halo',
    palette: {
      primary: '#94A3B8',
      secondary: '#1E293B',
      highlight: '#F8FAFC',
      core: '#E2E8F0',
      orbit: '#CBD5E1',
    },
  },
  {
    id: 'deep-galaxy',
    name: 'Futuristic Galaxy',
    description: 'Deep indigo nebula blended with violet and starlight',
    palette: {
      primary: '#4F46E5',
      secondary: '#1E1B4B',
      highlight: '#DDD6FE',
      core: '#818CF8',
      orbit: '#A855F7',
    },
  },
  {
    id: 'crimson-core',
    name: 'Crimson Pulse',
    description: 'Deep crimson shell with warm ember core',
    palette: {
      primary: '#B91C1C',
      secondary: '#450A0A',
      highlight: '#FECACA',
      core: '#EF4444',
      orbit: '#FCA5A5',
    },
  },
  {
    id: 'calm-amber',
    name: 'Calm Warmth',
    description: 'Soft golden amber for relaxed late-night focus',
    palette: {
      primary: '#D97706',
      secondary: '#451A03',
      highlight: '#FDE68A',
      core: '#F59E0B',
      orbit: '#FCD34D',
    },
  },
  {
    id: 'arctic-blue',
    name: 'Arctic Intelligence',
    description: 'Precision sapphire and violet-blue clarity',
    palette: {
      primary: '#2563EB',
      secondary: '#172554',
      highlight: '#BFDBFE',
      core: '#60A5FA',
      orbit: '#93C5FD',
    },
  },
  {
    id: 'emerald-calm',
    name: 'Emerald Focus',
    description: 'Restrained forest teal for long study sessions',
    palette: {
      primary: '#059669',
      secondary: '#064E3B',
      highlight: '#A7F3D0',
      core: '#34D399',
      orbit: '#6EE7B7',
    },
  },
];

export const ACCENT_COLORS = [
  { key: 'violet', label: 'Violet', hex: '#7C3AED', soft: '#A78BFA', tint: '#C4B5FD' },
  { key: 'indigo', label: 'Indigo', hex: '#4F46E5', soft: '#818CF8', tint: '#A5B4FC' },
  { key: 'blue', label: 'Sapphire', hex: '#2563EB', soft: '#60A5FA', tint: '#93C5FD' },
  { key: 'silver', label: 'Silver', hex: '#94A3B8', soft: '#CBD5E1', tint: '#E2E8F0' },
  { key: 'crimson', label: 'Crimson', hex: '#DC2626', soft: '#F87171', tint: '#FCA5A5' },
  { key: 'amber', label: 'Amber', hex: '#D97706', soft: '#F59E0B', tint: '#FCD34D' },
] as const;

export function getAccentPreset(hex?: string) {
  return ACCENT_COLORS.find((a) => a.hex.toLowerCase() === (hex ?? '').toLowerCase()) ?? ACCENT_COLORS[0];
}

const HEX_COLOR_RE = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

/**
 * Guarantees all 5 sphere custom palette slots are valid hex strings so Three.js
 * never receives undefined/malformed colour values during state merges or renders.
 */
export function normalizeCustomPalette(
  palette?: Partial<SphereCustomPalette> | null,
  fallback: SphereCustomPalette = SPHERE_PALETTE_PRESETS[0].palette,
): SphereCustomPalette {
  const primary = isValidHexColor(palette?.primary) ? palette!.primary.trim() : fallback.primary;
  return {
    primary,
    secondary: isValidHexColor(palette?.secondary) ? palette!.secondary.trim() : fallback.secondary,
    highlight: isValidHexColor(palette?.highlight) ? palette!.highlight.trim() : fallback.highlight,
    core: isValidHexColor(palette?.core) ? palette!.core.trim() : fallback.core,
    orbit: isValidHexColor(palette?.orbit) ? palette!.orbit.trim() : fallback.orbit,
  };
}

const COLOR_KEYWORDS: Array<{ match: RegExp; color: string }> = [
  { match: /\b(violet|purple|amethyst|lavender)\b/i, color: '#7C3AED' },
  { match: /\b(indigo|midnight)\b/i, color: '#4F46E5' },
  { match: /\b(blue|sapphire|navy|arctic|azure)\b/i, color: '#2563EB' },
  { match: /\b(cyan|ice|teal)\b/i, color: '#0891B2' },
  { match: /\b(silver|white|platinum|titanium|ice white)\b/i, color: '#CBD5E1' },
  { match: /\b(red|crimson|ruby|scarlet)\b/i, color: '#B91C1C' },
  { match: /\b(amber|gold|golden|warm|orange)\b/i, color: '#D97706' },
  { match: /\b(green|emerald|mint)\b/i, color: '#059669' },
  { match: /\b(pink|rose|magenta)\b/i, color: '#DB2777' },
];

export interface ParsedPaletteCommand {
  kind: 'custom' | 'reset_emotion';
  label: string;
  palette?: SphereCustomPalette;
}

function darkenHex(hex: string, factor = 0.28): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.round(((num >> 16) & 255) * factor));
  const g = Math.max(0, Math.round(((num >> 8) & 255) * factor));
  const b = Math.max(0, Math.round((num & 255) * factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function lightenHex(hex: string, mix = 0.55): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.round(((num >> 16) & 255) * (1 - mix) + 255 * mix));
  const g = Math.min(255, Math.round(((num >> 8) & 255) * (1 - mix) + 255 * mix));
  const b = Math.min(255, Math.round((num & 255) * (1 - mix) + 255 * mix));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Parses natural-language sphere appearance requests such as:
 * - "Make yourself purple and silver"
 * - "Use a deep blue and violet gradient"
 * - "Create a calm warm appearance"
 * - "Make your sphere look like a futuristic galaxy"
 * - "Reset sphere colors to emotions"
 */
export function parseSpherePaletteCommand(prompt: string): ParsedPaletteCommand | null {
  const clean = prompt.trim();
  if (!clean) return null;

  const mentionsAppearance =
    /\b(sphere|appearance|colou?r|palette|gradient|look like|make yourself|change yourself|glow|theme)\b/i.test(
      clean,
    ) ||
    /\b(?:turn|go|switch|change|set)(?:\s+(?:it|this|yourself|the\s+sphere|the\s+colou?r|colou?r))?(?:\s+(?:to|into))?\s+(?:violet|purple|indigo|blue|sapphire|cyan|ice|teal|silver|white|platinum|red|crimson|amber|gold|golden|orange|green|emerald|mint|pink|rose|magenta)\b/i.test(
      clean,
    );
  if (!mentionsAppearance) return null;

  if (/\b(reset|default|emotion|automatic|auto colou?r)\b/i.test(clean)) {
    return { kind: 'reset_emotion', label: 'Automatic emotional colors' };
  }

  if (/\b(galaxy|nebula|cosmos|space)\b/i.test(clean)) {
    const preset = SPHERE_PALETTE_PRESETS.find((p) => p.id === 'deep-galaxy')!;
    return { kind: 'custom', label: preset.name, palette: preset.palette };
  }

  if (/\b(calm|cozy|warm)\b/i.test(clean) && !/\b(purple|blue|red|green|silver|violet)\b/i.test(clean)) {
    const preset = SPHERE_PALETTE_PRESETS.find((p) => p.id === 'calm-amber')!;
    return { kind: 'custom', label: preset.name, palette: preset.palette };
  }

  const matchedColors: string[] = [];
  for (const entry of COLOR_KEYWORDS) {
    if (entry.match.test(clean) && !matchedColors.includes(entry.color)) {
      matchedColors.push(entry.color);
    }
  }

  if (matchedColors.length === 0) return null;

  const primary = matchedColors[0];
  const secondary = matchedColors[1] ? darkenHex(matchedColors[1], 0.45) : darkenHex(primary, 0.28);
  const orbit = matchedColors[1] ? matchedColors[1] : lightenHex(primary, 0.4);
  const core = matchedColors[1] ? lightenHex(primary, 0.28) : lightenHex(primary, 0.35);
  const highlight = lightenHex(matchedColors[1] ?? primary, 0.65);

  return {
    kind: 'custom',
    label: matchedColors.length > 1 ? 'Custom dual palette' : 'Custom palette',
    palette: { primary, secondary, highlight, core, orbit },
  };
}

/** Theme preference (AC-16, FR-25). public/theme-init.js applies the same rule before paint. */
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = 'delivery-theme';

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

export function readTheme(storage: Storage | undefined): Theme {
  const saved = storage?.getItem(THEME_KEY);
  return THEMES.includes(saved as Theme) ? (saved as Theme) : 'system';
}

export function saveTheme(storage: Storage | undefined, theme: Theme): void {
  storage?.setItem(THEME_KEY, theme);
}

export const isDark = (theme: Theme, systemPrefersDark: boolean): boolean =>
  theme === 'dark' || (theme === 'system' && systemPrefersDark);

import { useEffect, useState } from 'react';
import { resolveColors, type Colors, type ThemeMode } from '@yomu/core/theme';

const query = window.matchMedia('(prefers-color-scheme: dark)');

function cssName(key: string) {
  return `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** Publishes the shared palette as CSS custom properties (e.g. `--secondary-ink`). */
export function useTheme(mode: ThemeMode) {
  const [systemDark, setSystemDark] = useState(query.matches);
  useEffect(() => {
    const listener = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);

  const { colors, dark } = resolveColors(mode, systemDark);
  useEffect(() => {
    const root = document.documentElement;
    for (const [key, value] of Object.entries(colors) as [
      keyof Colors,
      string,
    ][])
      root.style.setProperty(cssName(key), value);
    root.style.colorScheme = dark ? 'dark' : 'light';
    root.dataset.theme = dark ? 'dark' : 'light';
  }, [colors, dark]);
  return dark;
}

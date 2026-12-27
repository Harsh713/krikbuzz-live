'use client';

import { IconMoon, IconSun } from './Icons';
import { useThemeMode } from './Providers';

export function ThemeToggle() {
  const { mode, toggleMode } = useThemeMode();
  const isDark = mode === 'dark';

  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      className="kb-focus inline-flex h-8 w-8 items-center justify-center rounded-[var(--kb-radius-sm)] border border-[var(--kb-border-strong)] text-[var(--kb-text-secondary)] transition-colors hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)]"
    >
      {isDark ? <IconSun className="h-3.5 w-3.5" /> : <IconMoon className="h-3.5 w-3.5" />}
    </button>
  );
}

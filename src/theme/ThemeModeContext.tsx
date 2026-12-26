import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CssBaseline, ThemeProvider, type PaletteMode } from '@mui/material';
import { createMd3Theme } from './md3Theme';

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'veloct.theme.preference';

interface ThemeModeContextValue {
  preference: ThemePreference;
  resolvedMode: PaletteMode;
  setPreference: (next: ThemePreference) => void;
  cyclePreference: () => void;
}

const ThemeModeContext = createContext<ThemeModeContextValue>({
  preference: 'system',
  resolvedMode: 'dark',
  setPreference: () => {},
  cyclePreference: () => {},
});

function readStoredPreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // Ignore storage unavailability in restricted contexts.
  }
  return 'system';
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors.
    }
  };

  const cyclePreference = () => {
    setPreference(preference === 'system' ? 'light' : preference === 'light' ? 'dark' : 'system');
  };

  const resolvedMode: PaletteMode = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedMode;
  }, [resolvedMode]);

  const theme = useMemo(() => createMd3Theme(resolvedMode), [resolvedMode]);

  const value = useMemo<ThemeModeContextValue>(
    () => ({ preference, resolvedMode, setPreference, cyclePreference }),
    [preference, resolvedMode],
  );

  return (
    <ThemeModeContext.Provider value={value}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode() {
  return useContext(ThemeModeContext);
}

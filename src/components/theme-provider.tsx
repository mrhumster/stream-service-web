import { useEffect, useState } from "react";
import {
  ThemeProviderContext,
  type Theme,
  type ThemeProviderState,
} from "@/components/theme-context";
import { MOVESET_ENABLED } from "@/feature/moveset/flags";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

const THEME_CLASSES = ["light", "dark", "soft", "moveset"];

function sanitizeTheme(theme: unknown, fallback: Theme): Theme {
  if (theme === "moveset" && !MOVESET_ENABLED) return "soft";
  if (
    theme === "light" ||
    theme === "soft" ||
    theme === "dark" ||
    theme === "system" ||
    (theme === "moveset" && MOVESET_ENABLED)
  ) {
    return theme;
  }
  return fallback;
}

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "vite-ui-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(() => {
    const fallback = sanitizeTheme(defaultTheme, "system");
    return sanitizeTheme(localStorage.getItem(storageKey), fallback);
  });

  useEffect(() => {
    const root = window.document.documentElement;

    root.classList.remove(...THEME_CLASSES);

    if (theme === "system") {
      const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")
        .matches
        ? "dark"
        : "light";

      root.classList.add(systemTheme);
      return;
    }

    if (theme === "soft") {
      root.classList.add("soft", "dark");
    } else {
      root.classList.add(theme);
    }
  }, [theme]);

  const value: ThemeProviderState = {
    theme,
    setTheme: (theme: Theme) => {
      const next = sanitizeTheme(theme, "system");
      localStorage.setItem(storageKey, next);
      setTheme(next);
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

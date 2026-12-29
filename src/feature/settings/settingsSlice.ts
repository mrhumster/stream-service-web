import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Theme } from "@/components/theme-context";
import { MOVESET_ENABLED } from "@/feature/moveset/flags";

interface SettingsState {
  autoplay: boolean;
  theme: Theme;
}

const STORAGE_KEY = "gocast-settings";

function normalizeTheme(theme: unknown): Theme {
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
  return "system";
}

function loadSettings(): SettingsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SettingsState>;
      return {
        autoplay: parsed.autoplay !== false,
        theme: normalizeTheme(parsed.theme),
      };
    }
  } catch { /* ignore */ }
  return { autoplay: true, theme: "system" };
}

function saveSettings(state: SettingsState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

const initialState: SettingsState = loadSettings();

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {
    setAutoplay(state, action: PayloadAction<boolean>) {
      state.autoplay = action.payload;
      saveSettings(state);
    },
    setTheme(state, action: PayloadAction<Theme>) {
      state.theme = action.payload;
      saveSettings(state);
    },
  },
});

export const { setAutoplay, setTheme } = settingsSlice.actions;
export const settingsReducer = settingsSlice.reducer;

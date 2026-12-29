import { Moon, Sun, Star, Swords } from "lucide-react";

import { Button } from "@/components/ui/8bit/button";
import { useTheme, type Theme } from "@/components/theme-context";
import { MOVESET_ENABLED } from "@/feature/moveset/flags";

const THEME_CYCLE: Theme[] = MOVESET_ENABLED
  ? ["light", "soft", "dark", "moveset"]
  : ["light", "soft", "dark"];

export function ModeToggle() {
  const { theme, setTheme } = useTheme();

  const cycle = () => {
    const index = THEME_CYCLE.indexOf(theme);
    const next = index === -1 ? "light" : THEME_CYCLE[(index + 1) % THEME_CYCLE.length];
    setTheme(next);
  };

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={cycle}
      className="pixel-border"
    >
      <Sun
        className={`absolute size-5 transition-all ${
          theme === "light" ? "rotate-0 scale-100" : "rotate-90 scale-0"
        }`}
      />
      <Star
        className={`absolute size-5 transition-all ${
          theme === "soft" ? "rotate-0 scale-100" : "rotate-90 scale-0"
        }`}
      />
      <Moon
        className={`absolute size-5 transition-all ${
          theme === "dark" ? "rotate-0 scale-100" : "-rotate-90 scale-0"
        }`}
      />
      <Swords
        className={`absolute size-5 transition-all ${
          theme === "moveset" ? "rotate-0 scale-100" : "rotate-90 scale-0"
        }`}
      />
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}

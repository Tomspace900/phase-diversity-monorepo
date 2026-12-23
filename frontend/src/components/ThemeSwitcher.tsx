import React, { useEffect, useState } from "react";
import { HeaderChoice } from "@/components/HeaderChoice";

type Theme = "auto" | "light" | "dark";

const THEMES: { value: Theme; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const THEME_KEY = "theme";

/** Nothing stored = auto, as read by the script of index.html before the first paint */
const storedTheme = (): Theme => {
  const stored = localStorage.getItem(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "auto";
};

export const ThemeSwitcher: React.FC = () => {
  const [theme, setTheme] = useState(storedTheme);

  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "auto" ? system.matches : theme === "dark"
      );
    apply();
    if (theme !== "auto") return;
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [theme]);

  const choose = (next: Theme) => {
    setTheme(next);
    try {
      if (next === "auto") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // Not remembered, that is all
    }
  };

  return (
    <HeaderChoice
      label="Theme"
      title="Auto: the theme of the system"
      options={THEMES}
      value={theme}
      onChange={choose}
    />
  );
};

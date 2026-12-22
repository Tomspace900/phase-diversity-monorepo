import React, { useState } from "react";

/** The initial theme is set before the first paint, by the script in index.html */
export const ThemeSwitcher: React.FC<{ className?: string }> = ({ className }) => {
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains("dark"));

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem("theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  };

  return (
    <button type="button" onClick={toggleTheme} className={className}>
      {isDark ? "Light theme" : "Dark theme"}
    </button>
  );
};

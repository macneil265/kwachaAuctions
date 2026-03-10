"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";

type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "kwacha-theme";
const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function applyTheme(theme: Theme) {
  const root = document.documentElement;

  if (theme === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }
}

function persistTheme(theme: Theme) {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  document.cookie = `${THEME_STORAGE_KEY}=${theme}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    const initial: Theme = stored === "dark" ? "dark" : "light";
    setTheme(initial);
    applyTheme(initial);
  }, []);

  function onChange(next: Theme) {
    setTheme(next);
    persistTheme(next);
    applyTheme(next);
  }

  const nextTheme: Theme = theme === "light" ? "dark" : "light";
  const label = theme === "light" ? "Switch to Dark Theme" : "Switch to Light Theme";
  const icon = theme === "light" ? <Moon size={16} /> : <Sun size={16} />;

  return <IconButton label={label} icon={icon} onClick={() => onChange(nextTheme)} tooltipSide="bottom" />;
}

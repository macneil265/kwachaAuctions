"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/ui/icon-button";

type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "kwacha-theme";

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
    localStorage.setItem(THEME_STORAGE_KEY, next);
    applyTheme(next);
  }

  const nextTheme: Theme = theme === "light" ? "dark" : "light";
  const label = theme === "light" ? "Switch to Dark Theme" : "Switch to Light Theme";
  const icon = theme === "light" ? <Moon size={16} /> : <Sun size={16} />;

  return <IconButton label={label} icon={icon} onClick={() => onChange(nextTheme)} tooltipSide="bottom" />;
}

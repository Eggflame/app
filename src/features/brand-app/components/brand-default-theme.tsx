"use client";

import { useTheme } from "next-themes";
import { useEffect } from "react";

export function BrandDefaultTheme() {
  const { setTheme } = useTheme();

  useEffect(() => {
    try {
      if (!window.localStorage.getItem("theme")) {
        setTheme("dark");
      }
    } catch {
      setTheme("dark");
    }
  }, [setTheme]);

  return null;
}

export const emailColors = {
  background: "#f7f7f5",
  card: "#fefdfd",
  foreground: "#191716",
  mutedForeground: "#4f5661",
  border: "#e6e5e4",
  primary: "#d83c00",
  primaryText: "#c82a00",
  primaryForeground: "#ffffff",
} as const;

export const emailFontFamily = "'Instrument Sans'";
export const emailFallbackFonts = ["Helvetica", "Arial", "sans-serif"] as const;
export const emailFontStack = [
  emailFontFamily,
  "-apple-system",
  "BlinkMacSystemFont",
  "'Segoe UI'",
  ...emailFallbackFonts,
].join(", ");
export const emailFontUrl =
  "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;600&display=swap";

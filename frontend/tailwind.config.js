/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Surfaces — neutral, layered from deepest to most raised
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        rail: "rgb(var(--c-rail) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        surface2: "rgb(var(--c-surface-2) / <alpha-value>)",
        surface3: "rgb(var(--c-surface-3) / <alpha-value>)",
        // Ink — text hierarchy (all ≥ 4.5:1 on surface except ink3)
        ink0: "rgb(var(--c-ink-0) / <alpha-value>)",
        ink1: "rgb(var(--c-ink-1) / <alpha-value>)",
        ink2: "rgb(var(--c-ink-2) / <alpha-value>)",
        ink3: "rgb(var(--c-ink-3) / <alpha-value>)",
        // One accent, four semantic tones
        accent: "rgb(var(--c-accent) / <alpha-value>)",
        accentSoft: "rgb(var(--c-accent-soft) / <alpha-value>)",
        ok: "rgb(var(--c-ok) / <alpha-value>)",
        warn: "rgb(var(--c-warn) / <alpha-value>)",
        danger: "rgb(var(--c-danger) / <alpha-value>)",
        info: "rgb(var(--c-info) / <alpha-value>)",
      },
      borderColor: {
        DEFAULT: "rgb(255 255 255 / 0.08)",
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono Variable"',
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      fontSize: {
        "2xs": ["11px", { lineHeight: "16px" }],
        xs: ["12px", { lineHeight: "16px" }],
        sm: ["13px", { lineHeight: "20px" }],
        base: ["14px", { lineHeight: "22px" }],
        lg: ["16px", { lineHeight: "24px" }],
        xl: ["20px", { lineHeight: "28px" }],
        "2xl": ["24px", { lineHeight: "32px" }],
        "3xl": ["32px", { lineHeight: "38px" }],
      },
      borderRadius: {
        sm: "6px",
        DEFAULT: "8px",
        md: "10px",
        lg: "14px",
        xl: "18px",
      },
      boxShadow: {
        card: "0 1px 0 0 rgb(255 255 255 / 0.04) inset, 0 1px 2px rgb(0 0 0 / 0.4)",
        pop: "0 1px 0 0 rgb(255 255 255 / 0.06) inset, 0 16px 48px -12px rgb(0 0 0 / 0.7), 0 4px 12px rgb(0 0 0 / 0.35)",
        accent: "0 0 0 1px rgb(var(--c-accent) / 0.5), 0 6px 20px -6px rgb(var(--c-accent) / 0.55)",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.22, 1, 0.36, 1)",
        "in-out": "cubic-bezier(0.65, 0, 0.35, 1)",
      },
      transitionDuration: {
        fast: "120ms",
        base: "200ms",
        slow: "320ms",
      },
      screens: {
        wide: "1360px",
      },
    },
  },
  plugins: [],
};

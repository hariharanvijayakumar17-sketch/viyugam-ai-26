/** @type {import('tailwindcss').Config} */
const rgb = (v) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // beautifului.dev vocabulary — neutral layers, ink scale, hover washes
        canvas: rgb("--c-canvas"),
        page: rgb("--c-canvas"),
        rail: rgb("--c-rail"),
        surface: rgb("--c-surface"),
        inset: rgb("--c-inset"),
        field: rgb("--c-field"),
        hover: "var(--hover)",
        "hover-2": "var(--hover-2)",
        line: "var(--line)",
        "line-strong": "var(--line-strong)",
        ink: {
          DEFAULT: rgb("--c-ink-0"),
          2: rgb("--c-ink-1"),
          3: rgb("--c-ink-2"),
        },
        accent: {
          DEFAULT: rgb("--c-accent"),
          ink: rgb("--c-accent-soft"),
          tint: "var(--accent-tint)",
        },
        green: { DEFAULT: rgb("--c-ok"), tint: "var(--green-tint)" },
        red: { DEFAULT: rgb("--c-danger"), tint: "var(--red-tint)" },
        orange: { DEFAULT: rgb("--c-warn"), tint: "var(--orange-tint)" },

        // Legacy aliases used across the app — same palette underneath
        surface2: rgb("--c-field"),
        surface3: rgb("--c-surface-3"),
        ink0: rgb("--c-ink-0"),
        ink1: rgb("--c-ink-1"),
        ink2: rgb("--c-ink-2"),
        ink3: rgb("--c-ink-3"),
        accentSoft: rgb("--c-accent-soft"),
        ok: rgb("--c-ok"),
        warn: rgb("--c-warn"),
        danger: rgb("--c-danger"),
        info: rgb("--c-info"),
      },
      borderColor: {
        DEFAULT: "var(--line)",
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "-apple-system", "BlinkMacSystemFont", '"Segoe UI"', "Roboto", "sans-serif"],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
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
        md: "8px",
        lg: "14px",
        xl: "18px",
        chip: "6px",
        control: "8px",
        card: "14px",
        window: "12px",
      },
      boxShadow: {
        hairline: "0 0 0 1px var(--line)",
        btn: "0 0 0 1px var(--line-strong), 0 1px 2px rgb(0 0 0 / 0.35)",
        card: "0 0 0 1px var(--line), 0 1px 2px rgb(0 0 0 / 0.3), 0 2px 10px rgb(0 0 0 / 0.18)",
        raised: "0 0 0 1px var(--line-strong), 0 4px 14px rgb(0 0 0 / 0.35), 0 1px 3px rgb(0 0 0 / 0.3)",
        overlay: "0 0 0 1px var(--line-strong), 0 24px 60px -12px rgb(0 0 0 / 0.7), 0 8px 20px rgb(0 0 0 / 0.35)",
        pop: "0 0 0 1px var(--line-strong), 0 24px 60px -12px rgb(0 0 0 / 0.7), 0 8px 20px rgb(0 0 0 / 0.35)",
        accent: "0 0 0 1.5px rgb(var(--c-accent))",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.23, 1, 0.32, 1)",
        "in-out": "cubic-bezier(0.77, 0, 0.175, 1)",
        snap: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      transitionDuration: {
        fast: "120ms",
        base: "200ms",
        slow: "320ms",
        400: "400ms",
      },
      spacing: {
        4.5: "18px",
        5.5: "22px",
        6.5: "26px",
        7.5: "30px",
      },
      screens: {
        wide: "1360px",
      },
    },
  },
  plugins: [],
};

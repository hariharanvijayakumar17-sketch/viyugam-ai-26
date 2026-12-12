/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        abyss: "#060A14",
        panel: "#0B1122",
        raise: "#101830",
        loft: "#182243",
        ink0: "#F2F5FF",
        ink1: "#A8B3D1",
        ink2: "#5F6B8C",
        agent: "#7C8CFF",
        agentSoft: "#A5B0FF",
        signal: "#3CE6C3",
        hold: "#F5B544",
        reject: "#FB6F6F",
        info: "#4CC3FF",
      },
      fontFamily: {
        sans: [
          '"Inter"',
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono"',
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      borderRadius: {
        agent: "12px",
      },
      boxShadow: {
        agent: "0 12px 32px rgba(2, 6, 18, 0.45)",
        glow: "0 6px 20px rgba(99, 115, 242, 0.35)",
      },
    },
  },
  plugins: [],
};

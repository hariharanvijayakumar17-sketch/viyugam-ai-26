/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F6F4EF",
        cream: "#ECE7DB",
        card: "#FFFFFF",
        wash: "#EFEBE3",
        ink: "#1B1E24",
        muted: "#5C6572",
        faint: "#9AA2B1",
        agent: "#574FE2",
        agentSoft: "#463FD6",
        signal: "#0E9F6E",
        hold: "#B45309",
        reject: "#DC2626",
        info: "#0284C7",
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
        agent: "16px",
      },
      boxShadow: {
        agent: "0 10px 28px rgba(27, 30, 36, 0.10)",
        glow: "0 6px 18px rgba(87, 79, 226, 0.25)",
      },
    },
  },
  plugins: [],
};

import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        canvas: "#FBF7F0",
        card: "#FFFDF9",
        cream: "#FBF7F0",
        paper: "#FFFDF9",
        sand: "#F3ECE0",
        accent: "#E14D2A",
        accentHover: "#C93D1C",
        accentAlt: "#0EA5E9",
        accentSoft: "#FFF0EB",
        brand: {
          50: "#FFF4F0",
          100: "#FFE3D9",
          200: "#FFC3AE",
          300: "#FF9977",
          400: "#F76B45",
          500: "#E14D2A",
          600: "#C93D1C",
          700: "#A52E13",
          800: "#852612",
          900: "#6C2213",
        },
        surface: {
          50: "#FBF7F0",
          100: "#F3ECE0",
          200: "#E5DBC8",
          300: "#D2C5AE",
          800: "#27272A",
          900: "#18181B",
          950: "#111111",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        body: ["var(--font-sans)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
      boxShadow: {
        subtle: "0 1px 2px 0 rgba(17, 17, 17, 0.06)",
        card: "0 1px 3px 0 rgba(17, 17, 17, 0.06), 0 1px 2px -1px rgba(17, 17, 17, 0.05)",
        brutal: "4px 4px 0px 0px #111111",
        "brutal-sm": "3px 3px 0px 0px #111111",
        "brutal-lg": "6px 6px 0px 0px #111111",
        elevated: "0 6px 16px -4px rgba(17, 17, 17, 0.09)",
        popover: "0 20px 25px -5px rgba(17, 17, 17, 0.14), 0 8px 10px -6px rgba(17, 17, 17, 0.10)",
        soft: "0 4px 12px -2px rgba(17, 17, 17, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;

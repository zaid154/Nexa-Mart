/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1rem",
        sm: "1.5rem",
        xl: "2rem",
      },
    },
    extend: {
      colors: {
        ink: {
          50: "#f7f8fa",
          100: "#eef1f5",
          200: "#dbe0e8",
          300: "#c2c9d4",
          400: "#878e9c",
          500: "#5b6472",
          600: "#3e4553",
          700: "#282d38",
          800: "#1a1e26",
          900: "#131720",
          950: "#0b0e14",
        },
        accent: {
          50: "#eef4fe",
          100: "#d3e2fc",
          200: "#a9c6f9",
          400: "#4d8bf4",
          500: "#2874f0",
          600: "#1e5fd0",
          700: "#1a4fa8",
        },
        copper: {
          50: "#fff4e5",
          100: "#ffe0b3",
          400: "#ff9f00",
          500: "#fb641b",
          600: "#e2560f",
        },
        success: { DEFAULT: "#388e3c", soft: "#e8f5e9", edge: "#a5d6a7" },
        danger: { DEFAULT: "#d13438", dark: "#a72226", soft: "#fbe9e9", edge: "#f0bcbd" },
        warning: { DEFAULT: "#b5690a", soft: "#fdf1e2", edge: "#f0d3a4" },
        paper: "#f1f3f6",
        footer: "#172337",
      },
      fontFamily: {
        sans: ["Roboto", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        display: ["Roboto", "-apple-system", "sans-serif"],
        mono: ["SFMono-Regular", "Consolas", "Menlo", "monospace"],
      },
      fontSize: {
        "2xs": ["11px", { lineHeight: "1.4" }],
      },
    },
  },
  plugins: [],
};

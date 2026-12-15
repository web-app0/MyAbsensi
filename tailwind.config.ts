import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#0D1B33",
          900: "#10213D",
          800: "#132644",
          700: "#1B355E",
        },
        royal: {
          700: "#1D4E9E",
          600: "#2463C7",
          500: "#2D7BE5",
          400: "#4796FF",
        },
        emerald: {
          500: "#19C864",
          600: "#12A852",
        },
      },
      boxShadow: {
        card: "0 10px 28px -6px rgba(16, 33, 61, 0.12)",
        soft: "0 6px 20px -4px rgba(19, 38, 68, 0.06)",
        nav: "0 -8px 28px -6px rgba(16, 33, 61, 0.08)",
        fab: "0 10px 24px -4px rgba(45, 123, 229, 0.48)",
      },
    },
  },
  plugins: [],
};

export default config;

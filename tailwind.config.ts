import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#0f2341", light: "#1e3a64" },
      },
    },
  },
  plugins: [],
} satisfies Config;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        accent: {
          50: "#eef4ff",
          100: "#dbe7ff",
          200: "#bed1ff",
          300: "#92b0ff",
          400: "#5d85ff",
          500: "#3a62f0",
          600: "#2b4dcc",
          700: "#2543b8",
          800: "#223b96",
          900: "#213576"
        }
      },
      boxShadow: {
        card: "0 8px 28px rgba(15, 23, 42, 0.06)",
        soft: "0 4px 14px rgba(15, 23, 42, 0.05)"
      }
    }
  },
  plugins: []
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/**/*.{html,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        vea: {
          bg: 'rgb(var(--vea-bg) / <alpha-value>)',
          surface: 'rgb(var(--vea-surface) / <alpha-value>)',
          border: 'rgb(var(--vea-border) / <alpha-value>)',
          accent: 'rgb(var(--vea-accent) / <alpha-value>)',
          'accent-hover': 'rgb(var(--vea-accent-hover) / <alpha-value>)',
          text: 'rgb(var(--vea-text) / <alpha-value>)',
          muted: 'rgb(var(--vea-muted) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/**/*.{ts,tsx}'],
  theme: {
    // Replacing rather than extending: a fixed instrument palette keeps stray
    // Tailwind defaults (indigo-500, slate-800) out of the build entirely.
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      black: '#000',
      white: '#fff',
      pane: 'var(--pane)',
      ink: {
        900: 'var(--ink-900)',
        850: 'var(--ink-850)',
        800: 'var(--ink-800)',
        750: 'var(--ink-750)',
        700: 'var(--ink-700)',
        600: 'var(--ink-600)',
        500: 'var(--ink-500)',
      },
      bone: {
        DEFAULT: 'var(--bone)',
        soft: 'var(--bone-soft)',
        dim: 'var(--bone-dim)',
        faint: 'var(--bone-faint)',
      },
      onair: { DEFAULT: 'var(--onair)', soft: 'var(--onair-soft)', edge: 'var(--onair-edge)' },
      stage: { DEFAULT: 'var(--stage)', soft: 'var(--stage-soft)', edge: 'var(--stage-edge)' },
      signal: {
        DEFAULT: 'var(--signal)',
        lift: 'var(--signal-lift)',
        soft: 'var(--signal-soft)',
        edge: 'var(--signal-edge)',
      },
      good: 'var(--good)',
      warn: 'var(--warn)',
    },
    borderRadius: {
      none: '0',
      control: 'var(--r-control)',
      panel: 'var(--r-panel)',
      float: 'var(--r-float)',
      full: '9999px',
    },
    fontSize: {
      micro: ['var(--t-micro)', '1.35'],
      small: ['var(--t-small)', '1.4'],
      base: ['var(--t-base)', '1.45'],
      mid: ['var(--t-mid)', '1.4'],
      lead: ['var(--t-lead)', '1.35'],
      head: ['var(--t-head)', '1.2'],
    },
    fontFamily: {
      sans: 'var(--font-ui)',
      num: 'var(--font-num)',
    },
    extend: {
      boxShadow: { lift: 'var(--lift)' },
      transitionTimingFunction: { out: 'var(--ease)' },
      spacing: {
        row: 'var(--row)',
        rail: 'var(--rail)',
        transport: 'var(--transport)',
        panelbar: 'var(--panelbar)',
        bar: 'var(--bar)',
      },
    },
  },
  plugins: [],
};

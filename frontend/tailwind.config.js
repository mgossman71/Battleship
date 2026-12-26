/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        stencil: ['"Stardos Stencil"', '"Black Ops One"', 'Impact', 'sans-serif'],
        sans: ['"Barlow Condensed"', '"Arial Narrow"', 'sans-serif'],
        type: ['"Special Elite"', '"Courier New"', 'monospace'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        // 1940s naval plotting room: gunmetal, brass, radar phosphor, chart paper, signal red.
        abyss: '#070b0e',
        hull: '#11181d', // page panels
        steel: '#1a2329',
        steel2: '#24303a',
        rivet: '#3a4852',
        line: '#2c3943',
        line2: '#3f505c',
        ink: '#e7e3d7',
        ink2: '#c3c4bb',
        muted: '#8b989d',
        brass: { DEFAULT: '#c9a24a', dark: '#94742c', light: '#e6c777', soft: '#2a2416' },
        phosphor: { DEFAULT: '#5cff9d', dim: '#2a8f58', deep: '#0b2a1a' },
        chart: '#e7dbbd',
        signal: { DEFAULT: '#e0533f', dark: '#a8352a' },
        sea: { DEFAULT: '#1d4a63', deep: '#0e2735', light: '#3f7d99' },
        win: '#7fd18b',
        loss: '#e0533f',
      },
      boxShadow: {
        panel: 'inset 0 1px 0 rgba(255,255,255,0.05), inset 0 -1px 0 rgba(0,0,0,0.5), 0 18px 40px -24px rgba(0,0,0,0.9)',
        brass: '0 0 0 1px rgba(201,162,74,0.55), 0 0 18px -4px rgba(201,162,74,0.45)',
        glow: '0 0 24px -2px rgba(92,255,157,0.45)',
      },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        'pop-in': { '0%': { transform: 'scale(0.94)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.25' } },
        stamp: {
          '0%': { transform: 'scale(2.6) rotate(-8deg)', opacity: '0' },
          '55%': { transform: 'scale(0.92) rotate(-8deg)', opacity: '1' },
          '70%': { transform: 'scale(1.04) rotate(-8deg)' },
          '100%': { transform: 'scale(1) rotate(-8deg)', opacity: '1' },
        },
        type: { from: { width: '0' }, to: { width: '100%' } },
        sweep: { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
      },
      animation: {
        'fade-up': 'fade-up 0.4s ease both',
        'pop-in': 'pop-in 0.25s ease both',
        blink: 'blink 1.1s steps(2, start) infinite',
        stamp: 'stamp 0.55s cubic-bezier(.2,.9,.3,1.2) both',
        sweep: 'sweep 4s linear infinite',
      },
    },
  },
  plugins: [],
};

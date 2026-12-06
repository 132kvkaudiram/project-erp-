import {goldBrown as brand,silver as neutral,cssPalette} from './src/config/themePalette.js';
const goldBrown=cssPalette('brand',brand),silver=cssPalette('neutral',neutral),saffron=goldBrown;
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Existing utility names remain compatible across all sections.
        teal:goldBrown, goldBrown, silver, saffron,
        slate:silver, gray:silver,
        amber:saffron, orange:saffron, yellow:saffron,
        blue:goldBrown, indigo:goldBrown, violet:goldBrown, purple:goldBrown,
        cyan:goldBrown, sky:goldBrown,
        emerald2: {
          600: '#059669',
          500: '#10b981',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Noto Sans Devanagari', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        premium: '0 8px 28px -12px rgb(var(--theme-shadow, 66 51 38) / 0.20)',
        glow: '0 0 0 1px rgb(var(--brand-400, 230 157 94) / 0.22), 0 8px 24px -10px rgb(var(--theme-shadow, 66 51 38) / 0.25)',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Coastal palette tuned for bright-sunlight contrast on an iPhone.
        sand: {
          50: '#FDFAF4',
          100: '#F7F0E2',
          200: '#EDE1CB',
          300: '#DFCDAC',
        },
        sea: {
          50: '#E6F2F4',
          100: '#C2E1E5',
          300: '#5FA8B3',
          500: '#0E7C86',
          600: '#0A616A',
          700: '#074A52',
          900: '#052D33',
        },
        navy: {
          700: '#0B3A57',
          800: '#08293D',
          900: '#051B29',
        },
        coral: {
          400: '#F07A54',
          500: '#E4572E',
          600: '#C13F1C',
        },
        dune: {
          400: '#E0B93F',
          500: '#C9A227',
          600: '#A2811A',
        },
        foam: '#7FD1C1',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          'Inter',
          'Segoe UI',
          'Roboto',
          'system-ui',
          'sans-serif',
        ],
        display: ['ui-serif', '"New York"', 'Georgia', 'Cambria', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(5,27,41,0.06), 0 8px 24px -12px rgba(5,27,41,0.25)',
        lift: '0 10px 30px -10px rgba(5,27,41,0.45)',
      },
      borderRadius: {
        xl2: '1.25rem',
      },
    },
  },
  plugins: [],
};

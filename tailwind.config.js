/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F8F7F4',
        surface: '#FFFFFF',
        ink: '#2C3035',
        muted: '#646B73',
        primary: {
          DEFAULT: '#4A6B82',
          hover: '#3C586C',
          soft: '#EAF0F4',
        },
        sage: {
          DEFAULT: '#5B8A72',
          soft: '#EBF3EE',
        },
        ochre: {
          DEFAULT: '#C48F5A',
          soft: '#FBF3EA',
        },
        border: '#E5E2DC',
      },
      fontFamily: {
        sans: [
          '"Noto Sans TC"',
          '"PingFang TC"',
          '"Microsoft JhengHei"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

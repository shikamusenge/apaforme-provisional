/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff8ff',
          100: '#dbeefe',
          200: '#bfe3fe',
          300: '#93d2fd',
          400: '#60b8fa',
          500: '#3b98f6',
          600: '#2578eb',
          700: '#1d62d8',
          800: '#1e50af',
          900: '#1e458a',
        },
      },
    },
  },
  plugins: [],
};
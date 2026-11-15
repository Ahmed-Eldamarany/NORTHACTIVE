/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f8fafc',
          100: '#f1f5f9',
          500: '#0284c7',
          600: '#0369a1',
          900: '#0f172a'
        }
      }
    }
  },
  plugins: []
};

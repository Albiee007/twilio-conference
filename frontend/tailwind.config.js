/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1a1a2e',
        accent: '#e63946',
        accent2: '#457b9d',
        accent3: '#2a9d8f',
      },
    },
  },
  plugins: [],
};

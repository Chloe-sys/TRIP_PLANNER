/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Primary palette per spec
        bgPrimary: '#FFFFFF', // main background
        bgSecondary: '#F8F9FA', // subtle sections
        textPrimary: '#1A1A1A',
        textSecondary: '#6C757D',

        primary: '#007BFF', // vibrant blue
        indigoBrand: '#6610F2', // deep indigo
        successBrand: '#28A745',
        warningBrand: '#FFC107',

        // Shades for headers/cards
        navy: {
          800: '#0B2344',
          900: '#081A33',
        },
        slateBlue: {
          100: '#e6f0ff',
          200: '#d1e4ff',
          300: '#b3d2ff',
        }
      }
    },
  },
  plugins: [],
}

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9eaff',
          200: '#b7d6ff',
          300: '#86b8ff',
          400: '#5796ff',
          500: '#3778f2',
          600: '#255fd6',
          700: '#1e4fb1',
          800: '#1c468f',
          900: '#1b3c74',
        }
      }
    },
  },
  plugins: [],
}

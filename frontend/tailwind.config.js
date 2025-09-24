/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Palette from spec
        background: '#FFFFFF', // primary background
        background2: '#F8F9FA', // secondary background
        text: '#1A1A1A', // primary text
        text2: '#6C757D', // secondary text
        brand: {
          primary: '#007BFF', // vibrant blue
          secondary: '#6610F2', // indigo
        },
        state: {
          success: '#28A745',
          warning: '#FFC107',
        }
      },
      boxShadow: {
        card: '0 10px 20px -5px rgba(0,0,0,0.08), 0 6px 10px -5px rgba(0,0,0,0.04)',
      },
      borderRadius: {
        xl: '14px',
      }
    },
  },
  plugins: [],
}

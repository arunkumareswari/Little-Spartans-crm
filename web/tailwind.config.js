/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Brand. `brand-600` is the accessible orange for text/buttons (5.06:1 on white).
        // `brand-500` (logo orange, 3.48:1) is for decoration and large icons only.
        brand: {
          50: '#FFF4E8',
          100: '#FFEDE0',
          500: '#F4510B',
          600: '#C93D04',
          700: '#A83303',
        },
        navy: {
          900: '#172B50',
          800: '#233966',
          600: '#485C82',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
    },
  },
  plugins: [],
};

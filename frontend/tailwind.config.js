/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#07090F',
        surface: {
          DEFAULT: '#0D111A',
          elevated: '#121826',
          hover: '#171E30',
        },
        border: {
          subtle: 'rgba(255, 255, 255, 0.07)',
          DEFAULT: 'rgba(255, 255, 255, 0.11)',
          strong: 'rgba(255, 255, 255, 0.18)',
        },
        accent: {
          indigo: '#6366F1',
          violet: '#8B5CF6',
          sky: '#38BDF8',
        },
      },
      boxShadow: {
        glow: '0 0 40px -12px rgba(99, 102, 241, 0.35)',
        'glow-sm': '0 0 20px -6px rgba(99, 102, 241, 0.4)',
        card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 12px 32px -12px rgba(0,0,0,0.6)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 12s linear infinite',
      },
    },
  },
  plugins: [],
}

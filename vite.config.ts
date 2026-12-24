import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: { modulePreload: { polyfill: false } }, // it fetches, which the security policy in vercel.json does not allow; without it nothing breaks
})

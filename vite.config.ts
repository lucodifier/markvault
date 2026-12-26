import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()], clearScreen: false,
  define: { 'process.env': {} },
  server: { host: '127.0.0.1', port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          markdown: ['react-markdown', 'remark-gfm'],
          editor: ['@codemirror/view', '@codemirror/lang-markdown'],
          excalidraw: ['@excalidraw/excalidraw'],
        },
      },
    },
  },
})

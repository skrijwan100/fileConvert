import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/pdfjs-dist/{cmaps,iccs,standard_fonts,wasm}',
          dest: 'converter-assets/pdf',
          rename: { stripBase: 2 },
        },
      ],
    }),
  ],
})

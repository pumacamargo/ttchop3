import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // El entry y la pagina Workspace (lazy) comparten React, Firebase y los
        // iconos, asi que un solo bundle superaba el umbral de 500 kB de Vite.
        // En vez de silenciar el aviso, agrupamos las librerias pesadas por
        // paquete para dejar cada chunk por debajo del limite.
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('/@firebase/firestore/') || id.includes('/firebase/firestore/'))
            return 'firebase-firestore'
          if (id.includes('/@firebase/auth/') || id.includes('/firebase/auth/')) return 'firebase-auth'
          if (id.includes('/@firebase/storage/') || id.includes('/firebase/storage/'))
            return 'firebase-storage'
          if (id.includes('/@firebase/') || id.includes('/firebase/')) return 'firebase'
          if (id.includes('/lucide-react/')) return 'lucide'
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
        },
      },
    },
  },
})

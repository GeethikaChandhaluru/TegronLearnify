import { defineConfig, splitVendorChunkPlugin } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    splitVendorChunkPlugin(),   // splits node_modules into a separate vendor chunk
  ],

  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://tegronlearnify-2.onrender.com',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'https://tegronlearnify-2.onrender.com',
        changeOrigin: true,
      },
    },
  },

  build: {
    // Increase chunk-size warning limit (we know what we're doing)
    chunkSizeWarningLimit: 600,

    rollupOptions: {
      output: {
        // Fine-grained manual chunks so each page loads only what it needs
        manualChunks(id) {
          // React core — always cached after first visit
          if (id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/')) {
            return 'react-core';
          }
          // Router — small, separate cache bucket
          if (id.includes('node_modules/react-router')) {
            return 'router';
          }
          // Axios + toast — UI utilities
          if (id.includes('node_modules/axios') ||
              id.includes('node_modules/react-hot-toast')) {
            return 'ui-libs';
          }
          // Admin pages — only downloaded when admin logs in
          if (id.includes('/pages/admin/')) {
            return 'admin';
          }
          // Auth pages
          if (id.includes('/pages/auth/')) {
            return 'auth';
          }
          // User pages
          if (id.includes('/pages/user/')) {
            return 'user';
          }
        },

        // Content-hash file names → long-term browser caching
        entryFileNames:  'assets/[name].[hash].js',
        chunkFileNames:  'assets/[name].[hash].js',
        assetFileNames:  'assets/[name].[hash].[ext]',
      },
    },

    // Minify with esbuild (default, fastest)
    minify: 'esbuild',

    // Generate source maps for production debugging (disable if bundle size is critical)
    sourcemap: false,

    // Target modern browsers — smaller output, no polyfill bloat
    target: 'es2020',
  },

  // Unit/integration tests (npm test)
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
  },

  // Optimise dependencies pre-bundling
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', 'axios', 'react-hot-toast'],
  },
});

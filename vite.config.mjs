import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const localOnly = {
  name: 'local-only',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const site = req.headers['sec-fetch-site']
      if (new URL(req.url, 'http://x').pathname.toLowerCase().startsWith('/__open-in-editor') || site === 'cross-site') { res.statusCode = 403; return res.end('forbidden') }
      res.setHeader('content-security-policy', "frame-ancestors 'none'")
      next()
    })
  },
}

export default defineConfig({ plugins: [localOnly, react()], define: { __FRAME_PORT__: Number(process.env.CENTER_FRAME_PORT || 4749), __API_PORT__: Number(process.env.CENTER_PORT || 4748) }, server: { cors: false, proxy: { '/api': `http://127.0.0.1:${process.env.CENTER_PORT || 4748}` } } })

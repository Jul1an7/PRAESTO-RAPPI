import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// En local, sirve /api/chat con el mismo handler que usa Vercel en producción,
// así `npm run dev` funciona sin instalar la CLI de Vercel.
function apiLocal() {
  return {
    name: 'api-local',
    configureServer(server) {
      server.middlewares.use('/api/chat', async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        req.body = body ? JSON.parse(body) : {};
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (obj) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(obj)); };
        const { default: handler } = await server.ssrLoadModule('/api/chat.js');
        await handler(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), '')); // lee .env.local
  return { plugins: [react(), apiLocal()] };
});

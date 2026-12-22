import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { getDb, getDbPath } from './src/server/db.ts';
import { createApiRouter } from './src/server/routes.ts';

async function startServer() {
  // Initialize empty relational schema & built-in system configuration only (zero sample data)
  getDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', createApiRouter());

  const isProduction = process.env['NODE_ENV'] === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const PORT = Number(process.env['PORT'] || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SCHOOLDESK server running on http://0.0.0.0:${PORT} (DB: ${getDbPath()})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal SCHOOLDESK startup error:', err);
  process.exit(1);
});

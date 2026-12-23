import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: 'SCHOOLDESK',
      backend: 'firebase',
      timestamp: new Date().toISOString(),
    });
  });

  // Always return structured JSON for unmatched API routes rather than HTML fallback
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found. SCHOOLDESK now uses Firebase Firestore directly.' });
  });

  // Return structured JSON on unexpected server errors under /api
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('API error:', err.message);
      res.status(500).json({ error: 'Internal server error.' });
      return;
    }
    next(err);
  });

  const isProduction = process.env['NODE_ENV'] === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      console.warn(`Production build directory not found at ${distDir}. Run "npm run build" first.`);
    }
  }

  const PORT = Number(process.env['PORT'] || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SCHOOLDESK server running on http://0.0.0.0:${PORT} (Backend: Firebase Firestore & Auth)`);
  });
}

startServer().catch((err) => {
  console.error('Fatal SCHOOLDESK startup error:', err);
  process.exit(1);
});

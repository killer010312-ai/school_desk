import { Router } from 'express';
import { createAcademicRouter } from './routes/academicRoutes.ts';
import { createAdminRouter } from './routes/adminRoutes.ts';
import { createAuthRouter } from './routes/authRoutes.ts';
import { createOperationsRouter } from './routes/operationsRoutes.ts';
import { createPublicRouter } from './routes/publicRoutes.ts';
import { createWardenRouter } from './routes/wardenRoutes.ts';

export function createApiRouter(): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ ok: true, app: 'SCHOOLDESK', timestamp: new Date().toISOString() });
  });
  router.use(createPublicRouter());
  router.use(createAuthRouter());
  router.use(createAdminRouter());
  router.use(createAcademicRouter());
  router.use(createOperationsRouter());
  router.use(createWardenRouter());
  return router;
}

import express, { Router } from 'express';
import mongoose, { Connection } from 'mongoose';
import { localDate } from '../nudes/calendar';
import { NudesConfig } from '../nudes/config';
import { createAccountController } from '../nudes/controllers/account';
import { createAuthController } from '../nudes/controllers/auth';
import { createCalendarController } from '../nudes/controllers/calendar';
import { createPhotosController } from '../nudes/controllers/photos';
import { initializeNudes } from '../nudes/initialize';
import { requireAuth, requireEditor } from '../nudes/middleware/auth';
import { handleNudesError, notFound, serviceUnavailable } from '../nudes/middleware/errors';
import { parseImage, requireDate, requireImageType } from '../nudes/middleware/photos';
import { rateLimit } from '../nudes/middleware/rateLimit';
import { noCache, nudesCors, requireAllowedOrigin, requireApiRequest } from '../nudes/middleware/security';
import { NudesDependencies } from '../nudes/types';

export function buildNudesRouter(config: NudesConfig, deps: NudesDependencies): Router {
  const router = Router();
  const today = () => localDate(deps.now?.() ?? new Date(), config.timeZone);
  const auth = createAuthController(config, deps);
  const account = createAccountController(config, deps.auth);
  const calendar = createCalendarController(config, deps.photos, today);
  const photos = createPhotosController(config, deps.photos, today);
  const validateDate = requireDate(config.year);
  const writeLimit = rateLimit(15, 60_000);

  router.use(noCache, requireAllowedOrigin(config.frontendOrigin), nudesCors(config.frontendOrigin));

  // Public Telegram OAuth endpoints.
  router.get('/auth/login', rateLimit(30, 60_000), auth.login);
  router.get('/auth/callback', rateLimit(30, 60_000), auth.callback);
  router.get('/auth/resume', rateLimit(30, 60_000), auth.resume);

  // All remaining requests use the private fetch contract.
  router.use(requireApiRequest(config.frontendOrigin));
  router.post('/auth/exchange', rateLimit(30, 60_000), express.json({ limit: '1kb', inflate: false }), auth.exchange);
  router.post('/auth/logout', auth.logout);
  router.use(requireAuth(config, deps.auth));

  // Authenticated endpoints (viewer and editor).
  router.get('/me', account.me);
  router.get('/calendar', calendar);
  router.get('/photos/:date', validateDate, photos.get);

  // Modification endpoints (editor only).
  router.put('/photos/:date', requireEditor, validateDate, writeLimit, requireImageType, parseImage, photos.save);
  router.delete('/photos/:date', requireEditor, validateDate, writeLimit, photos.remove);
  router.delete('/photos', requireEditor, writeLimit, photos.removeAll);
  router.put('/access/viewer', requireEditor, writeLimit, express.json({ limit: '1kb', inflate: false }), account.setViewerAccess);

  router.use(notFound, handleNudesError);
  return router;
}

export function createNudesRouter(connection: Connection = mongoose.connection): Router {
  const router = Router();
  let ready: Router | undefined;

  // Private-service initialization cannot prevent the existing API from starting.
  void initializeNudes(connection)
    .then((context) => {
      if (!context) return;
      ready = buildNudesRouter(context.config, context.deps);
      console.log('[nudes] Service ready');
    })
    .catch(() => console.error('[nudes] Initialization failed, service disabled'));

  router.use(noCache, (req, res, next) => (ready ?? serviceUnavailable)(req, res, next));
  return router;
}

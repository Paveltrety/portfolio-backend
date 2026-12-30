import { RequestHandler } from 'express';
import { AuthStore } from '../authStore';
import { roleForId } from '../calendar';
import { NudesConfig } from '../config';
import { getBearerToken } from '../tokens';

export const requireAuth =
  (config: NudesConfig, auth: AuthStore): RequestHandler =>
  async (req, res, next) => {
    const token = getBearerToken(req);
    const telegramId = token && (await auth.sessionUser(token));

    if (!telegramId) {
      res.set('WWW-Authenticate', 'Bearer').status(401).json({ message: 'Unauthorized' });
      return;
    }

    const role = roleForId(telegramId, config.viewerId, config.editorId);
    if (!role || (role === 'viewer' && !(await auth.viewerEnabled()))) {
      res.status(403).json({ message: 'Forbidden' });
      return;
    }

    res.locals.role = role;
    next();
  };

export const requireEditor: RequestHandler = (_req, res, next) => {
  if (res.locals.role !== 'editor') {
    res.status(403).json({ message: 'Forbidden' });
    return;
  }
  next();
};

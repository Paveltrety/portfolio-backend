import { RequestHandler } from 'express';
import { AuthStore } from '../authStore';
import { NudesRole } from '../calendar';
import { NudesConfig } from '../config';

export function createAccountController(config: NudesConfig, auth: AuthStore) {
  const me: RequestHandler = async (_req, res) => {
    const role = res.locals.role as NudesRole;
    res.json({ role, ...(role === 'editor' ? { viewerEnabled: await auth.viewerEnabled() } : {}) });
  };

  const setViewerAccess: RequestHandler = async (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') {
      res.status(400).json({ message: 'Expected enabled: boolean' });
      return;
    }
    await auth.setViewerEnabled(req.body.enabled, config.viewerId);
    res.status(204).end();
  };

  return { me, setViewerAccess };
}

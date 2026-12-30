import { RequestHandler } from 'express';
import { NudesRole } from '../calendar';

export function createAccountController() {
  const me: RequestHandler = (_req, res) => {
    const role = res.locals.role as NudesRole;
    res.json({ role });
  };

  return { me };
}

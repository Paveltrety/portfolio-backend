import { CookieOptions, Request } from 'express';
import { tokenFormat } from './tokens';

export const LOGIN_COOKIE = '__Host-nudes_login';
export const RESUME_COOKIE = '__Host-nudes_resume';

// Cookies are used only during top-level OAuth/resume navigations, not for private API fetches.
export const loginCookieOptions: CookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
export const resumeCookieOptions: CookieOptions = { ...loginCookieOptions };

export function getCookie(req: Request, name: string): string | null {
  const values = (req.headers.cookie ?? '')
    .split(';')
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${name}=`));

  if (values.length !== 1) return null;

  const value = values[0].slice(name.length + 1);
  return tokenFormat(value) ? value : null;
}

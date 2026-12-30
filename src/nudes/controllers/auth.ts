import { RequestHandler, Response } from 'express';
import { BrowserSession, LOGIN_MS, SESSION_MS } from '../authStore';
import { roleForId } from '../calendar';
import { NudesConfig } from '../config';
import { getCookie, LOGIN_COOKIE, loginCookieOptions, RESUME_COOKIE, resumeCookieOptions } from '../cookies';
import { exchangeTelegramCode, telegramAuthUrl } from '../telegram';
import { getBearerToken, pkceChallenge, randomToken, tokenFormat } from '../tokens';
import { NudesDependencies } from '../types';

export function createAuthController(config: NudesConfig, { auth, exchangeCode = exchangeTelegramCode }: NudesDependencies) {
  const getAllowedRole = async (telegramId: string) => {
    const role = roleForId(telegramId, config.viewerId, config.editorId);
    if (role === 'viewer' && !(await auth.viewerEnabled())) return null;
    return role;
  };

  const redirectWithGrant = async (res: Response, browserSession: BrowserSession, clientChallenge: string) => {
    // The URL contains only a short-lived PKCE-bound grant, never a reusable access token.
    const grant = randomToken();
    await auth.createGrant(grant, browserSession, clientChallenge);
    res.redirect(303, `${config.frontendOrigin}/#code=${grant}`);
  };

  const login: RequestHandler = async (req, res) => {
    const clientChallenge = req.query.code_challenge;
    if (!tokenFormat(clientChallenge)) {
      res.status(400).json({ message: 'Invalid code challenge' });
      return;
    }

    const oldState = getCookie(req, LOGIN_COOKIE);
    if (oldState) await auth.consumeLogin(oldState);

    // Separate PKCE pairs for the Telegram exchange and the final browser exchange.
    const state = randomToken();
    const verifier = randomToken();
    await auth.createLogin(state, verifier, clientChallenge);

    res.cookie(LOGIN_COOKIE, state, { ...loginCookieOptions, maxAge: LOGIN_MS });
    res.redirect(302, telegramAuthUrl(config, state, verifier));
  };

  const callback: RequestHandler = async (req, res) => {
    const { state, code } = req.query;
    const boundState = getCookie(req, LOGIN_COOKIE);
    res.clearCookie(LOGIN_COOKIE, loginCookieOptions);

    if (!tokenFormat(state) || state !== boundState) {
      res.status(400).json({ message: 'Invalid login attempt' });
      return;
    }

    const attempt = await auth.consumeLogin(state);
    if (!attempt || !tokenFormat(attempt.clientChallenge) || typeof code !== 'string' || !code || code.length > 4096) {
      res.status(400).json({ message: 'Invalid login attempt' });
      return;
    }

    let telegramId: string;
    try {
      telegramId = await exchangeCode(config, code, attempt.verifier);
    } catch {
      res.redirect(303, `${config.frontendOrigin}/?auth=failed`);
      return;
    }

    if (!(await getAllowedRole(telegramId))) {
      res.redirect(303, `${config.frontendOrigin}/?auth=denied`);
      return;
    }

    const oldResumeToken = getCookie(req, RESUME_COOKIE);
    if (oldResumeToken) await auth.deleteBrowserSession(oldResumeToken);
    const resumeToken = randomToken();
    const browserSession = await auth.createBrowserSession(resumeToken, telegramId);
    res.cookie(RESUME_COOKIE, resumeToken, { ...resumeCookieOptions, maxAge: SESSION_MS });
    await redirectWithGrant(res, browserSession, attempt.clientChallenge);
  };

  const resume: RequestHandler = async (req, res) => {
    const clientChallenge = req.query.code_challenge;
    if (!tokenFormat(clientChallenge)) {
      res.status(400).json({ message: 'Invalid code challenge' });
      return;
    }

    const resumeToken = getCookie(req, RESUME_COOKIE);
    const browserSession = resumeToken && (await auth.getBrowserSession(resumeToken));
    if (!browserSession || !(await getAllowedRole(browserSession.telegramId))) {
      if (resumeToken) await auth.deleteBrowserSession(resumeToken);
      res.clearCookie(RESUME_COOKIE, resumeCookieOptions);
      res.redirect(303, `${config.frontendOrigin}/?auth=required`);
      return;
    }

    await redirectWithGrant(res, browserSession, clientChallenge);
  };

  const exchange: RequestHandler = async (req, res) => {
    const { code, code_verifier: verifier } = req.body ?? {};
    if (!tokenFormat(code) || !tokenFormat(verifier)) {
      res.status(400).json({ message: 'Invalid exchange request' });
      return;
    }

    const grant = await auth.consumeGrant(code, pkceChallenge(verifier));
    if (!grant) {
      res.status(401).json({ message: 'Invalid or expired login code' });
      return;
    }

    const role = await getAllowedRole(grant.telegramId);
    if (!role) {
      res.status(403).json({ message: 'Forbidden' });
      return;
    }

    const token = randomToken();
    const expiresAt = await auth.issueAccessToken(grant.sessionHash, grant.telegramId, token);
    if (!expiresAt) {
      res.status(401).json({ message: 'Session expired or revoked' });
      return;
    }
    const expiresIn = Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    res.json({ accessToken: token, tokenType: 'Bearer', expiresIn, role });
  };

  const logout: RequestHandler = async (req, res) => {
    const token = getBearerToken(req);
    if (token) await auth.deleteSession(token);
    res.status(204).end();
  };

  return { login, callback, resume, exchange, logout };
}

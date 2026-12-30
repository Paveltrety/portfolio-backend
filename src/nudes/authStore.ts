import { Connection, Schema } from 'mongoose';
import { randomToken, tokenHash } from './tokens';

export const SESSION_MS = 60 * 60 * 1000;
export const LOGIN_MS = 10 * 60 * 1000;
export const GRANT_MS = 60 * 1000;

interface LoginAttempt {
  stateHash: string;
  verifier: string;
  clientChallenge: string;
  expiresAt: Date;
}
interface LoginGrant {
  codeHash: string;
  clientChallenge: string;
  telegramId: string;
  sessionHash: string;
  expiresAt: Date;
}
interface Session {
  tokenHash: string;
  resumeHash: string;
  telegramId: string;
  expiresAt: Date;
}
export interface BrowserSession {
  sessionHash: string;
  telegramId: string;
  expiresAt: Date;
}

export interface AuthStore {
  createLogin(state: string, verifier: string, clientChallenge: string): Promise<void>;
  consumeLogin(state: string): Promise<Pick<LoginAttempt, 'verifier' | 'clientChallenge'> | null>;
  createGrant(code: string, browserSession: BrowserSession, clientChallenge: string): Promise<void>;
  consumeGrant(code: string, clientChallenge: string): Promise<Pick<BrowserSession, 'sessionHash' | 'telegramId'> | null>;
  createBrowserSession(resumeToken: string, telegramId: string): Promise<BrowserSession>;
  getBrowserSession(resumeToken: string): Promise<BrowserSession | null>;
  deleteBrowserSession(resumeToken: string): Promise<void>;
  issueAccessToken(sessionHash: string, telegramId: string, token: string): Promise<Date | null>;
  sessionUser(token: string): Promise<string | null>;
  deleteSession(token: string): Promise<void>;
}

// Reuse the application's existing connection. Keep the private collections separate.
export async function createAuthStore(connection: Connection): Promise<AuthStore> {
  await connection.asPromise();
  const schemaOptions = { bufferCommands: false, autoIndex: false, autoCreate: false };
  const login = connection.model<LoginAttempt>(
    'NudesLogin',
    new Schema<LoginAttempt>(
      {
        stateHash: { type: String, required: true, unique: true },
        verifier: { type: String, required: true },
        clientChallenge: { type: String, required: true },
        expiresAt: { type: Date, required: true, expires: 0 },
      },
      schemaOptions,
    ),
    'nudes_login_attempts',
  );
  const grant = connection.model<LoginGrant>(
    'NudesLoginGrant',
    new Schema<LoginGrant>(
      {
        codeHash: { type: String, required: true, unique: true },
        sessionHash: { type: String, required: true },
        clientChallenge: { type: String, required: true },
        telegramId: { type: String, required: true, index: true },
        expiresAt: { type: Date, required: true, expires: 0 },
      },
      schemaOptions,
    ),
    'nudes_login_grants',
  );
  const session = connection.model<Session>(
    'NudesSession',
    new Schema<Session>(
      {
        tokenHash: { type: String, required: true, unique: true },
        resumeHash: { type: String, required: true, unique: true, sparse: true },
        telegramId: { type: String, required: true, index: true },
        expiresAt: { type: Date, required: true, expires: 0 },
      },
      schemaOptions,
    ),
    'nudes_sessions',
  );
  await Promise.all([login.createIndexes(), grant.createIndexes(), session.createIndexes()]);

  return {
    async createLogin(state, verifier, clientChallenge) {
      await login.create({ stateHash: tokenHash(state), verifier, clientChallenge, expiresAt: new Date(Date.now() + LOGIN_MS) });
    },
    async consumeLogin(state) {
      // Atomic and one-time; explicit expiry check is needed because Mongo TTL runs asynchronously.
      const attempt = await login.findOneAndDelete({ stateHash: tokenHash(state), expiresAt: { $gt: new Date() } }).lean();
      return attempt ? { verifier: attempt.verifier, clientChallenge: attempt.clientChallenge } : null;
    },
    async createGrant(code, browserSession, clientChallenge) {
      await grant.create({
        codeHash: tokenHash(code),
        telegramId: browserSession.telegramId,
        sessionHash: browserSession.sessionHash,
        clientChallenge,
        expiresAt: new Date(Math.min(Date.now() + GRANT_MS, browserSession.expiresAt.getTime())),
      });
    },
    async consumeGrant(code, clientChallenge) {
      // Match the PKCE challenge and consume the grant atomically, so it cannot be replayed.
      const found = await grant.findOneAndDelete({ codeHash: tokenHash(code), clientChallenge, expiresAt: { $gt: new Date() } }).lean();
      return found?.sessionHash ? { telegramId: found.telegramId, sessionHash: found.sessionHash } : null;
    },
    async createBrowserSession(resumeToken, telegramId) {
      const resumeHash = tokenHash(resumeToken);
      const expiresAt = new Date(Date.now() + SESSION_MS);
      // An undisclosed random placeholder preserves the unique tokenHash index until the first exchange.
      await session.create({ resumeHash, tokenHash: tokenHash(randomToken()), telegramId, expiresAt });
      return { sessionHash: resumeHash, telegramId, expiresAt };
    },
    async getBrowserSession(resumeToken) {
      const found = await session.findOne({ resumeHash: tokenHash(resumeToken), expiresAt: { $gt: new Date() } }).lean();
      return found ? { sessionHash: found.resumeHash, telegramId: found.telegramId, expiresAt: found.expiresAt } : null;
    },
    async deleteBrowserSession(resumeToken) {
      await session.deleteOne({ resumeHash: tokenHash(resumeToken) });
    },
    async issueAccessToken(sessionHash, telegramId, token) {
      // Rotate the access token without extending the original session expiration.
      const updated = await session
        .findOneAndUpdate(
          { resumeHash: sessionHash, telegramId, expiresAt: { $gt: new Date() } },
          { $set: { tokenHash: tokenHash(token) } },
          { new: true },
        )
        .lean();
      return updated?.expiresAt ?? null;
    },
    async sessionUser(token) {
      const found = await session.findOne({ tokenHash: tokenHash(token), expiresAt: { $gt: new Date() } }).lean();
      return found?.telegramId ?? null;
    },
    async deleteSession(token) {
      await session.deleteOne({ tokenHash: tokenHash(token) });
    },
  };
}

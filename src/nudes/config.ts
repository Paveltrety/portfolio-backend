import path from 'node:path';
import { localDate } from './calendar';

export interface NudesConfig {
  frontendOrigin: string;
  apiOrigin: string;
  clientId: string;
  clientSecret: string;
  viewerId: string;
  editorId: string;
  storageDir: string;
  encryptionKey: Buffer;
  year: number;
  timeZone: string;
}

const required = (env: NodeJS.ProcessEnv, name: string) => {
  const value = env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
};

const httpsOrigin = (value: string, name: string) => {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${name} must be an HTTPS origin`);
  }
  return url.origin;
};

export function readNudesConfig(env: NodeJS.ProcessEnv): NudesConfig | null {
  if (env.NUDES_ENABLED !== 'true') return null;

  const viewerId = required(env, 'NUDES_VIEWER_TELEGRAM_ID');
  const editorId = required(env, 'NUDES_EDITOR_TELEGRAM_ID');
  const clientId = required(env, 'NUDES_TELEGRAM_CLIENT_ID');
  if (![viewerId, editorId, clientId].every((id) => /^[1-9]\d{0,19}$/.test(id)) || viewerId === editorId) {
    throw new Error('Invalid Telegram IDs');
  }

  const key = required(env, 'NUDES_ENCRYPTION_KEY');
  if (!/^[\da-f]{64}$/i.test(key)) throw new Error('NUDES_ENCRYPTION_KEY must be 32 bytes encoded as hex');

  const storageDir = required(env, 'NUDES_STORAGE_DIR');
  if (!path.isAbsolute(storageDir) || path.normalize(storageDir) === path.parse(storageDir).root) {
    throw new Error('NUDES_STORAGE_DIR must be an absolute private directory');
  }

  const year = Number(required(env, 'NUDES_CALENDAR_YEAR'));
  if (!Number.isInteger(year) || year < 2000 || year > 9999) throw new Error('Invalid calendar year');
  const timeZone = env.NUDES_TIME_ZONE || 'Europe/Moscow';
  // Fail closed on an invalid time zone, rather than accidentally unlocking a day early.
  localDate(new Date(), timeZone);

  return {
    frontendOrigin: httpsOrigin(required(env, 'NUDES_FRONTEND_ORIGIN'), 'NUDES_FRONTEND_ORIGIN'),
    apiOrigin: httpsOrigin(required(env, 'NUDES_API_ORIGIN'), 'NUDES_API_ORIGIN'),
    clientId,
    clientSecret: required(env, 'NUDES_TELEGRAM_CLIENT_SECRET'),
    viewerId,
    editorId,
    storageDir: path.normalize(storageDir),
    encryptionKey: Buffer.from(key, 'hex'),
    year,
    timeZone,
  };
}

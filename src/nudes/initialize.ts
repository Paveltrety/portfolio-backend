import { Connection } from 'mongoose';
import { createAuthStore } from './authStore';
import { NudesConfig, readNudesConfig } from './config';
import { PhotoStore } from './photos';
import { NudesDependencies } from './types';

interface NudesContext {
  config: NudesConfig;
  deps: NudesDependencies;
}

export async function initializeNudes(connection: Connection): Promise<NudesContext | null> {
  let config: NudesConfig | null;
  try {
    config = readNudesConfig(process.env);
  } catch {
    console.error('[nudes] Invalid configuration, service disabled');
    return null;
  }

  if (!config) return null;

  const photos = new PhotoStore(config.storageDir, config.encryptionKey, config.year);
  await photos.init();
  const auth = await createAuthStore(connection);

  return { config, deps: { auth, photos } };
}

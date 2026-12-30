import { AuthStore } from './authStore';
import { PhotoStore } from './photos';
import { exchangeTelegramCode } from './telegram';

export interface NudesDependencies {
  auth: AuthStore;
  photos: Pick<PhotoStore, 'list' | 'read' | 'write' | 'delete'>;
  exchangeCode?: typeof exchangeTelegramCode;
  now?: () => Date;
}

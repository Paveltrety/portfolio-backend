import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { calendarDates, validCalendarDate } from './calendar';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_INPUT_PIXELS = 25_000_000;
const MAX_STORED_BYTES = MAX_UPLOAD_BYTES + 32;
const MAGIC = Buffer.from('NDS1');
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export class InvalidPhotoError extends Error {}

// Decode a limited set of raster formats, then re-encode. No original file or EXIF is retained.
export async function sanitizePhoto(input: Buffer, contentType: string): Promise<Buffer> {
  const formats: Record<string, string> = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
  const format = formats[contentType];
  if (!format) throw new InvalidPhotoError(`Unsupported image content type: ${contentType}`);
  if (!input.length) throw new InvalidPhotoError('Empty image');
  if (input.length > MAX_UPLOAD_BYTES) throw new InvalidPhotoError(`Image exceeds upload size limit: ${input.length}`);
  // Load the native image library only when the private service processes an upload.
  const { default: sharp } = await import('sharp');
  try {
    const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'warning', animated: false });
    const metadata = await image.metadata();
    if (metadata.format !== format) throw new InvalidPhotoError(`Image format does not match Content-Type: ${metadata.format}`);
    if ((metadata.pages ?? 1) !== 1) throw new InvalidPhotoError('Animated or multi-page images are not supported');
    if (metadata.width && metadata.height && metadata.width * metadata.height > MAX_INPUT_PIXELS) {
      throw new InvalidPhotoError('Image exceeds 25 megapixels');
    }
    const result = await image
      .rotate()
      .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 87 })
      .toBuffer();
    if (!result.length || result.length > MAX_UPLOAD_BYTES) throw new InvalidPhotoError('Processed image exceeds size limit');
    return result;
  } catch (error) {
    if (error instanceof InvalidPhotoError) throw error;
    // Map known decoder failures to fixed messages, never expose raw libvips errors.
    if (error instanceof Error && error.message.includes('Input image exceeds pixel limit')) {
      throw new InvalidPhotoError('Image exceeds 25 megapixels');
    }
    if (error instanceof Error && error.message.includes('Warning treated as error due to failOn setting')) {
      throw new InvalidPhotoError('Image decoder reported a warning');
    }
    throw new InvalidPhotoError('Image decoding failed');
  }
}

export function encryptPhoto(photo: Buffer, date: string, key: Buffer): Buffer {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`nudes:v1:${date}`));
  const encrypted = Buffer.concat([cipher.update(photo), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]);
}

export function decryptPhoto(data: Buffer, date: string, key: Buffer): Buffer {
  const offset = MAGIC.length + IV_LENGTH + TAG_LENGTH;
  if (data.length <= offset || !data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Invalid encrypted photo');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(MAGIC.length, MAGIC.length + IV_LENGTH));
  decipher.setAAD(Buffer.from(`nudes:v1:${date}`));
  decipher.setAuthTag(data.subarray(MAGIC.length + IV_LENGTH, offset));
  return Buffer.concat([decipher.update(data.subarray(offset)), decipher.final()]);
}

const isNotFound = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

export class PhotoStore {
  private directory!: string;

  constructor(
    private readonly storageDir: string,
    private readonly key: Buffer,
    private readonly year: number,
  ) {}

  async init() {
    await mkdir(this.storageDir, { recursive: true, mode: 0o700 });
    const info = await lstat(this.storageDir);
    if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o077) !== 0 || (process.getuid && info.uid !== process.getuid())) {
      throw new Error('Photo directory must be owned by the service user with mode 0700');
    }
    this.directory = await realpath(this.storageDir);
    // Recover encrypted temporary files left by a crash. This store is for a single Node instance.
    for (const name of await readdir(this.directory)) {
      if (/^\.[a-f0-9]{32}\.tmp$/.test(name)) {
        await unlink(path.join(this.directory, name)).catch((error) => {
          if (!isNotFound(error)) throw error;
        });
      }
    }
  }

  private file(date: string): string {
    if (!this.directory || !validCalendarDate(date, this.year)) throw new Error('Invalid date or uninitialized storage');
    return path.join(this.directory, `${date}.enc`);
  }

  async list(): Promise<string[]> {
    const dates = await Promise.all(
      calendarDates(this.year).map(async (date) => {
        try {
          const info = await lstat(this.file(date));
          if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unexpected storage entry');
          return date;
        } catch (error) {
          if (isNotFound(error)) return null;
          throw error;
        }
      }),
    );
    return dates.filter((date): date is string => date !== null);
  }

  async read(date: string): Promise<Buffer | null> {
    try {
      const handle = await open(this.file(date), constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > MAX_STORED_BYTES) throw new Error('Invalid photo file');
        return decryptPhoto(await handle.readFile(), date, this.key);
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async write(date: string, jpeg: Buffer): Promise<void> {
    const target = this.file(date);
    const temporary = path.join(this.directory, `.${randomBytes(16).toString('hex')}.tmp`);
    const encrypted = encryptPhoto(jpeg, date, this.key);
    const handle = await open(temporary, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(encrypted);
        await handle.sync();
      } finally {
        await handle.close();
      }
      // Atomic replacement: readers see either a complete old file or a complete new file.
      await rename(temporary, target);
    } finally {
      await unlink(temporary).catch((error) => {
        if (!isNotFound(error)) throw error;
      });
    }
  }

  async delete(date: string): Promise<void> {
    await unlink(this.file(date)).catch((error) => {
      if (!isNotFound(error)) throw error;
    });
  }
}

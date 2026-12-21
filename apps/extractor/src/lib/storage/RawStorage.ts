import { Bucket, Storage } from '@google-cloud/storage';
import { PassThroughClient } from 'google-auth-library';

export interface RawStorage {
  exists(key: string): Promise<boolean>;
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

export class GcsRawStorage implements RawStorage {
  private readonly bucket: Bucket;

  constructor(storage: Storage, bucketName: string) {
    this.bucket = storage.bucket(bucketName);
  }

  async exists(key: string): Promise<boolean> {
    const [exists] = await this.bucket.file(key).exists();
    return exists;
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.bucket.file(key).save(data);
  }

  async get(key: string): Promise<Buffer> {
    const [buffer] = await this.bucket.file(key).download();
    return buffer;
  }

  async delete(key: string): Promise<void> {
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }

  async list(prefix: string): Promise<string[]> {
    const normalizedPrefix = prefix.endsWith('/') ? prefix : `${prefix}/`;
    const [files] = await this.bucket.getFiles({ prefix: normalizedPrefix });
    return files
      .map((file) => file.name)
      .filter((name) => name !== normalizedPrefix);
  }
}

let defaultStorage: RawStorage | null = null;

export function getRawStorage(): RawStorage {
  if (defaultStorage) {
    return defaultStorage;
  }

  const isProdGcs =
    process.env.NODE_ENV === 'production' && !process.env.STORAGE_EMULATOR_HOST;

  if (isProdGcs) {
    const bucketName = process.env.GCS_BUCKET;
    if (!bucketName) {
      throw new Error(
        'GCS_BUCKET environment variable is required in production'
      );
    }
    defaultStorage = new GcsRawStorage(new Storage(), bucketName);
    return defaultStorage;
  }

  const port = process.env.GCS_EMULATOR_PORT || '4443';
  const apiEndpoint = (
    process.env.STORAGE_EMULATOR_HOST || `http://127.0.0.1:${port}`
  ).replace(/\/+$/, '');
  const bucketName = process.env.GCS_BUCKET || 'openextract-raw-dev';

  const storage = new Storage({
    projectId: process.env.GCS_PROJECT_ID || 'local-dev',
    apiEndpoint,
    authClient: new PassThroughClient(),
  });

  defaultStorage = new GcsRawStorage(storage, bucketName);
  return defaultStorage;
}

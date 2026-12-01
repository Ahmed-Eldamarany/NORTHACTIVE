import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from './env.js';

let s3ClientInstance = null;

export function getWorkerStorageClient() {
  if (!s3ClientInstance) {
    s3ClientInstance = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY
      }
    });
  }
  return s3ClientInstance;
}

/**
 * Downloads an object from MinIO/S3 as a Buffer.
 * @param {string} bucket
 * @param {string} key
 * @returns {Promise<Buffer>}
 */
export async function getObjectBuffer(bucket, key) {
  const client = getWorkerStorageClient();
  const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await response.Body.transformToByteArray();
  return Buffer.from(bytes);
}

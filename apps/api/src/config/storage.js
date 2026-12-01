import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';
import { env } from './env.js';

let s3ClientInstance = null;
const verifiedBuckets = new Set();

/**
 * Returns a singleton S3-compatible client configured for MinIO / S3.
 * @returns {S3Client}
 */
export function getStorageClient() {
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
 * Ensures the target bucket exists in MinIO/S3, creating it if missing.
 * @param {string} [bucket=env.S3_BUCKET]
 */
export async function ensureBucketExists(bucket = env.S3_BUCKET) {
  if (verifiedBuckets.has(bucket)) return;
  const client = getStorageClient();
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    verifiedBuckets.add(bucket);
  } catch (err) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchBucket') {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      verifiedBuckets.add(bucket);
      return;
    }
    throw err;
  }
}

/**
 * Uploads a buffer to object storage.
 * @param {object} params
 * @param {string} [params.bucket]
 * @param {string} params.key
 * @param {Buffer} params.body
 * @param {string} params.contentType
 * @param {Record<string, string>} [params.metadata]
 */
export async function putObject({ bucket = env.S3_BUCKET, key, body, contentType, metadata }) {
  await ensureBucketExists(bucket);
  const client = getStorageClient();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      Metadata: metadata
    })
  );
  return { bucket, key };
}

/**
 * Retrieves an object stream and metadata from object storage.
 * @param {object} params
 * @param {string} [params.bucket]
 * @param {string} params.key
 */
export async function getObject({ bucket = env.S3_BUCKET, key }) {
  const client = getStorageClient();
  return client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
}

/**
 * Deletes an object from object storage.
 * @param {object} params
 * @param {string} [params.bucket]
 * @param {string} params.key
 */
export async function deleteObject({ bucket = env.S3_BUCKET, key }) {
  const client = getStorageClient();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

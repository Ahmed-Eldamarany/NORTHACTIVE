import crypto from 'node:crypto';
import { checkDatabaseConnection, prisma } from '../apps/api/src/config/database.js';
import { checkRedisConnection } from '../apps/worker/src/config/redis.js';
import dotenv from 'dotenv';

dotenv.config();

function getSignatureKey(key, dateStamp, regionName, serviceName) {
  const kDate = crypto
    .createHmac('sha256', 'AWS4' + key)
    .update(dateStamp)
    .digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(regionName).digest();
  const kService = crypto.createHmac('sha256', kRegion).update(serviceName).digest();
  return crypto.createHmac('sha256', kService).update('aws4_request').digest();
}

async function verifySiloS3() {
  const endpoint = process.env.S3_ENDPOINT || 'http://localhost:9000';
  const accessKey = process.env.S3_ACCESS_KEY || 'minioadmin';
  const secretKey = process.env.S3_SECRET_KEY || 'minioadmin';
  const region = process.env.S3_REGION || 'us-east-1';

  try {
    // 1. Check native Silo liveness probe
    const liveRes = await fetch(`${endpoint}/minio/health/live`);
    const liveOk = liveRes.status === 200;

    // 2. Perform authenticated SigV4 S3 ListBuckets operation
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const service = 's3';
    const algorithm = 'AWS4-HMAC-SHA256';
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const payloadHash = crypto.createHash('sha256').update('').digest('hex');
    const url = new URL(endpoint);
    const hostHeader = url.host;

    const canonicalHeaders = `host:${hostHeader}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = `GET\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

    const stringToSign = `${algorithm}\n${amzDate}\n${credentialScope}\n${crypto
      .createHash('sha256')
      .update(canonicalRequest)
      .digest('hex')}`;

    const signingKey = getSignatureKey(secretKey, dateStamp, region, service);
    const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    const authHeader = `${algorithm} Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const s3Res = await fetch(`${endpoint}/`, {
      method: 'GET',
      headers: {
        host: hostHeader,
        'x-amz-date': amzDate,
        'x-amz-content-sha256': payloadHash,
        Authorization: authHeader
      }
    });

    const s3Authenticated = s3Res.status === 200;
    return {
      ok: liveOk && s3Authenticated,
      healthEndpointStatus: liveRes.status,
      s3AuthStatus: s3Res.status,
      statusText: s3Res.statusText
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function run() {
  console.log('================================================================');
  console.log(' NORTHACTIVE — Task 001.1 Infrastructure Verification');
  console.log('================================================================');

  console.log('\n[1/3] Testing PostgreSQL connectivity...');
  const dbResult = await checkDatabaseConnection(5000);
  console.log('PostgreSQL Result:', dbResult);

  console.log('\n[2/3] Testing Redis connectivity...');
  const redisResult = await checkRedisConnection(5000);
  console.log('Redis Result:', redisResult);

  console.log('\n[3/3] Testing Silo / S3 storage connectivity...');
  const s3Result = await verifySiloS3();
  console.log('Silo/S3 Result:', s3Result);

  await prisma.$disconnect();

  const allPassed = dbResult.ok && redisResult.ok && s3Result.ok;
  console.log('\n================================================================');
  console.log(` Infrastructure Verification Summary: ${allPassed ? 'ALL PASSED' : 'SOME FAILED'}`);
  console.log('================================================================');

  if (!allPassed) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Verification failed with unexpected error:', err);
  process.exit(1);
});

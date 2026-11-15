import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const envExamplePath = path.join(rootDir, '.env.example');
const envPath = path.join(rootDir, '.env');

console.log('Verifying environment configuration...');

if (!fs.existsSync(envExamplePath)) {
  console.error('ERROR: .env.example is missing!');
  process.exit(1);
}

if (!fs.existsSync(envPath)) {
  console.warn('WARNING: .env not found. Copying .env.example to .env for local development...');
  fs.copyFileSync(envExamplePath, envPath);
  console.log('Created .env successfully.');
} else {
  console.log('OK: .env and .env.example are present.');
}

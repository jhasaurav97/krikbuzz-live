import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Always resolve the repository-root .env from source location, so runtime,
// seed, and direct workspace commands use the same environment file.
const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootEnvPath = path.resolve(serverDirectory, '..', '.env');
dotenv.config({ path: rootEnvPath });

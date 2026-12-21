#!/usr/bin/env node
const { execSync } = require('child_process');
const http = require('http');
const https = require('https');
const path = require('path');
const { Client } = require('pg');

const REPO_ROOT = path.resolve(__dirname, '..');

const GCS_PORT = process.env.GCS_EMULATOR_PORT || '4443';
const EMULATOR_HOST = (
  process.env.STORAGE_EMULATOR_HOST || `http://127.0.0.1:${GCS_PORT}`
).replace(/\/+$/, '');
const BUCKET_NAME = process.env.GCS_BUCKET || 'tesla-data-dev';

const PG_PORT = process.env.POSTGRES_PORT || '5432';
const PG_USER = process.env.POSTGRES_USER || 'postgres';
const PG_PASSWORD = process.env.POSTGRES_PASSWORD || 'postgres';
const PG_DB = process.env.POSTGRES_DB || 'tesla_extractors_dev';
const DATABASE_URL =
  process.env.DATABASE_URL ||
  `postgresql://${encodeURIComponent(PG_USER)}:${encodeURIComponent(
    PG_PASSWORD
  )}@127.0.0.1:${PG_PORT}/${encodeURIComponent(PG_DB)}`;

function getComposeEnv() {
  const env = { ...process.env };
  if (process.env.DATABASE_URL) {
    try {
      const parsed = new URL(process.env.DATABASE_URL);
      if (parsed.port) env.POSTGRES_PORT = parsed.port;
      if (parsed.username) env.POSTGRES_USER = decodeURIComponent(parsed.username);
      if (parsed.password) env.POSTGRES_PASSWORD = decodeURIComponent(parsed.password);
      const db = parsed.pathname.replace(/^\/+/, '');
      if (db) env.POSTGRES_DB = decodeURIComponent(db);
    } catch {
      // ignore invalid URL, pg client will report the connection error
    }
  }
  return env;
}

function isLocalDatabaseUrl() {
  if (!process.env.DATABASE_URL) return true;
  try {
    const host = new URL(process.env.DATABASE_URL).hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '::1';
  } catch {
    return false;
  }
}

function request(urlString, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(
      url,
      {
        method: options.method || 'GET',
        headers: options.headers || {},
        timeout: 3000,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode || 0, body });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function hasDockerDaemon() {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function waitFor(checkFn, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkFn()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function isGcsUp() {
  try {
    const res = await request(`${EMULATOR_HOST}/storage/v1/b`);
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}

async function ensureBucket(bucketName) {
  const check = await request(
    `${EMULATOR_HOST}/storage/v1/b/${encodeURIComponent(bucketName)}`
  );
  if (check.status >= 200 && check.status < 300) {
    return;
  }

  const payload = JSON.stringify({ name: bucketName });
  const create = await request(`${EMULATOR_HOST}/storage/v1/b`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
    body: payload,
  });

  if (create.status < 200 || create.status >= 300) {
    throw new Error(
      `No se pudo crear el bucket "${bucketName}" (HTTP ${create.status}): ${create.body}`
    );
  }
  console.log(`[local-deps] Bucket GCS "${bucketName}" creado.`);
}

async function isPostgresUp() {
  const client = new Client({
    connectionString: DATABASE_URL,
    connectionTimeoutMillis: 2000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

function startComposeServices(services) {
  if (!hasDockerDaemon()) {
    console.error(
      `[local-deps] Faltan dependencias locales (${services.join(
        ', '
      )}) y Docker no está disponible. Inicia Docker o levántalas manualmente.`
    );
    process.exit(1);
  }

  console.log(
    `[local-deps] Levantando servicios con Docker Compose: ${services.join(
      ', '
    )}...`
  );
  execSync(`docker compose up -d ${services.join(' ')}`, {
    cwd: REPO_ROOT,
    env: getComposeEnv(),
    stdio: 'inherit',
  });
}

async function main() {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.SKIP_LOCAL_DEPS === 'true' ||
    process.env.SKIP_LOCAL_DEPS === '1'
  ) {
    return;
  }

  const skipGcs =
    process.env.STORAGE_DRIVER === 'gcs' ||
    process.env.SKIP_LOCAL_GCS === 'true' ||
    process.env.SKIP_LOCAL_GCS === '1';
  const skipPg = !isLocalDatabaseUrl();

  const gcsUp = skipGcs ? true : await isGcsUp();
  const pgUp = skipPg ? true : await isPostgresUp();

  const toStart = [];
  if (!gcsUp) toStart.push('gcs-emulator');
  if (!pgUp) toStart.push('postgres');

  if (toStart.length > 0) {
    startComposeServices(toStart);
  }

  if (!skipGcs) {
    if (!gcsUp) {
      const ready = await waitFor(isGcsUp, 30000);
      if (!ready) {
        console.error(
          `[local-deps] El emulador GCS no respondió en ${EMULATOR_HOST} después de 30s.`
        );
        process.exit(1);
      }
      console.log(`[local-deps] Emulador GCS listo en ${EMULATOR_HOST}`);
    } else {
      console.log(`[local-deps] Emulador GCS ya disponible en ${EMULATOR_HOST}`);
    }
    await ensureBucket(BUCKET_NAME);
  }

  if (!skipPg) {
    if (!pgUp) {
      const ready = await waitFor(isPostgresUp, 30000);
      if (!ready) {
        console.error(
          `[local-deps] PostgreSQL no respondió en ${DATABASE_URL} después de 30s.`
        );
        process.exit(1);
      }
      console.log(`[local-deps] PostgreSQL listo.`);
    } else {
      console.log(`[local-deps] PostgreSQL ya disponible.`);
    }
  }

  console.log(
    `[local-deps] Dependencias locales listas (GCS bucket: ${BUCKET_NAME}, Postgres: ${PG_DB}).`
  );
}

main().catch((err) => {
  console.error('[local-deps] Error:', err.message || err);
  process.exit(1);
});

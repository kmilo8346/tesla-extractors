#!/usr/bin/env node
const { execSync } = require('child_process');
const http = require('http');
const https = require('https');
const path = require('path');
const { Client } = require('pg');

const REPO_ROOT = path.resolve(__dirname, '..');

const GCS_PORT = process.env.GCS_EMULATOR_PORT || '4443';
const GCS_UI_PORT = process.env.GCS_UI_PORT || '8082';
const PGWEB_PORT = process.env.PGWEB_PORT || '8081';
const EMULATOR_HOST = (
  process.env.STORAGE_EMULATOR_HOST || `http://127.0.0.1:${GCS_PORT}`
).replace(/\/+$/, '');
const BUCKET_NAME = process.env.GCS_BUCKET || 'openextract-raw-dev';

const PG_PORT = process.env.POSTGRES_PORT || '5432';
const PG_USER = process.env.POSTGRES_USER || 'postgres';
const PG_PASSWORD = process.env.POSTGRES_PASSWORD || 'postgres';
const PG_DB = process.env.POSTGRES_DB || 'openextract_dev';
const DATABASE_URL =
  process.env.DATABASE_URL ||
  `postgresql://${encodeURIComponent(PG_USER)}:${encodeURIComponent(
    PG_PASSWORD
  )}@127.0.0.1:${PG_PORT}/${encodeURIComponent(PG_DB)}`;

function parseDatabaseUrl() {
  try {
    return new URL(DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL tiene un formato de URL inválido.');
  }
}

function getComposeEnv(parsedDbUrl) {
  const env = { ...process.env };
  if (process.env.DATABASE_URL) {
    if (parsedDbUrl.port) env.POSTGRES_PORT = parsedDbUrl.port;
    if (parsedDbUrl.username) {
      env.POSTGRES_USER = decodeURIComponent(parsedDbUrl.username);
    }
    if (parsedDbUrl.password) {
      env.POSTGRES_PASSWORD = decodeURIComponent(parsedDbUrl.password);
    }
    const db = parsedDbUrl.pathname.replace(/^\/+/, '');
    if (db) env.POSTGRES_DB = decodeURIComponent(db);
  }
  return env;
}

function isLocalHost(hostname) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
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

async function isHttpUp(urlString) {
  try {
    const res = await request(urlString);
    return res.status >= 200 && res.status < 400;
  } catch {
    return false;
  }
}

async function isGcsUp() {
  return isHttpUp(`${EMULATOR_HOST}/storage/v1/b`);
}

async function isGcsUiUp() {
  return isHttpUp(`http://127.0.0.1:${GCS_UI_PORT}/`);
}

async function isPgwebUp() {
  return isHttpUp(`http://127.0.0.1:${PGWEB_PORT}/`);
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

async function ensureDatabase(parsedDbUrl) {
  const dbName = decodeURIComponent(parsedDbUrl.pathname.replace(/^\/+/, ''));
  if (!dbName || !/^[a-z0-9_]+$/i.test(dbName)) {
    return false;
  }
  const adminUrl = new URL(parsedDbUrl.toString());
  adminUrl.pathname = '/postgres';
  const admin = new Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 2000,
  });
  try {
    await admin.connect();
    const res = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName]
    );
    if (res.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${dbName}"`);
      console.log(`[local-deps] Base de datos PostgreSQL "${dbName}" creada.`);
    }
    return true;
  } catch {
    return false;
  } finally {
    await admin.end().catch(() => {});
  }
}

async function isPostgresUp(parsedDbUrl) {
  const client = new Client({
    connectionString: DATABASE_URL,
    connectionTimeoutMillis: 2000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch (err) {
    if (err && err.code === '3D000' && parsedDbUrl) {
      return ensureDatabase(parsedDbUrl);
    }
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

function startComposeServices(services, composeEnv) {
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
    env: composeEnv,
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

  const parsedDbUrl = parseDatabaseUrl();
  const skipGcs =
    process.env.STORAGE_DRIVER === 'gcs' ||
    process.env.SKIP_LOCAL_GCS === 'true' ||
    process.env.SKIP_LOCAL_GCS === '1';
  const skipPg = !isLocalHost(parsedDbUrl.hostname);

  const gcsUp = skipGcs ? true : await isGcsUp();
  const gcsUiUp = skipGcs ? true : await isGcsUiUp();
  const pgUp = skipPg ? true : await isPostgresUp(parsedDbUrl);
  const pgwebUp = skipPg ? true : await isPgwebUp();

  const coreToStart = [];
  if (!gcsUp) coreToStart.push('gcs-emulator');
  if (!pgUp) coreToStart.push('postgres');

  const uiToStart = [];
  if (!gcsUiUp) uiToStart.push('gcs-ui');
  if (!pgwebUp) uiToStart.push('pgweb');

  const composeEnv = getComposeEnv(parsedDbUrl);

  if (coreToStart.length > 0) {
    startComposeServices(coreToStart, composeEnv);
  }

  if (uiToStart.length > 0 && hasDockerDaemon()) {
    try {
      startComposeServices(uiToStart, composeEnv);
    } catch (err) {
      console.warn(
        `[local-deps] No se pudieron iniciar las UIs opcionales (${uiToStart.join(
          ', '
        )}): ${err.message || err}`
      );
    }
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
      const ready = await waitFor(() => isPostgresUp(parsedDbUrl), 30000);
      if (!ready) {
        const dbTarget = `${parsedDbUrl.hostname}:${
          parsedDbUrl.port || '5432'
        }${parsedDbUrl.pathname}`;
        console.error(
          `[local-deps] PostgreSQL no respondió en ${dbTarget} después de 30s.`
        );
        process.exit(1);
      }
      console.log(`[local-deps] PostgreSQL listo.`);
    } else {
      console.log(`[local-deps] PostgreSQL ya disponible.`);
    }

    console.log('[local-deps] Aplicando migraciones de PostgreSQL...');
    execSync('npx node-pg-migrate up -m apps/extractor/migrations', {
      cwd: REPO_ROOT,
      env: { ...process.env, DATABASE_URL },
      stdio: 'inherit',
    });
  }

  const uiLinks = [];
  if (!skipPg) uiLinks.push(`pgweb: http://127.0.0.1:${PGWEB_PORT}`);
  if (!skipGcs) uiLinks.push(`gcs-ui: http://127.0.0.1:${GCS_UI_PORT}`);

  console.log(
    `[local-deps] Dependencias locales listas (GCS bucket: ${BUCKET_NAME}, Postgres: ${PG_DB}${
      uiLinks.length ? ` | ${uiLinks.join(', ')}` : ''
    }).`
  );
}

main().catch((err) => {
  console.error('[local-deps] Error:', err.message || err);
  process.exit(1);
});

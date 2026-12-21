#!/usr/bin/env node
const { execSync } = require('child_process');
const http = require('http');
const https = require('https');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const PORT = process.env.GCS_EMULATOR_PORT || '4443';
const EMULATOR_HOST = (
  process.env.STORAGE_EMULATOR_HOST || `http://localhost:${PORT}`
).replace(/\/+$/, '');
const BUCKET_NAME = process.env.GCS_BUCKET || 'tesla-data-dev';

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

async function isEmulatorUp() {
  try {
    const res = await request(`${EMULATOR_HOST}/storage/v1/b`);
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}

function hasDockerDaemon() {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function waitForEmulator(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isEmulatorUp()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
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
  console.log(`[local-gcs] Bucket "${bucketName}" creado.`);
}

async function main() {
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.STORAGE_DRIVER === 'gcs' ||
    process.env.SKIP_LOCAL_GCS === 'true' ||
    process.env.SKIP_LOCAL_GCS === '1'
  ) {
    return;
  }

  if (await isEmulatorUp()) {
    console.log(`[local-gcs] Emulador GCS ya disponible en ${EMULATOR_HOST}`);
  } else {
    if (!hasDockerDaemon()) {
      console.error(
        `[local-gcs] El emulador GCS no está corriendo en ${EMULATOR_HOST} y Docker no está disponible. Inicia Docker o levanta el emulador manualmente.`
      );
      process.exit(1);
    }

    console.log('[local-gcs] Levantando emulador GCS con Docker Compose...');
    execSync('docker compose up -d gcs-emulator', {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    });

    const ready = await waitForEmulator();
    if (!ready) {
      console.error(
        `[local-gcs] El emulador GCS no respondió en ${EMULATOR_HOST} después de 30s.`
      );
      process.exit(1);
    }
    console.log(`[local-gcs] Emulador GCS listo en ${EMULATOR_HOST}`);
  }

  await ensureBucket(BUCKET_NAME);
  console.log(`[local-gcs] Listo (bucket: ${BUCKET_NAME}).`);
}

main().catch((err) => {
  console.error('[local-gcs] Error:', err.message || err);
  process.exit(1);
});

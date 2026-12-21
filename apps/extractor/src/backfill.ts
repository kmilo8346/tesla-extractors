import fs from 'fs';
import path from 'path';
import chalk from 'chalk';
import type { BaseExtractor } from './lib/extractors/BaseExtractor';

type TargetEnv = 'local' | 'production';

interface CliOptions {
  env: TargetEnv;
  sources: string[];
  all: boolean;
  overwrite: boolean;
  uploadOnly: boolean;
  dataPath: string;
}

function loadEnvFile(
  filePath: string,
  override = false
): Record<string, string> | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const loaded: Record<string, string> = {};
  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    loaded[key] = value;
    if (override || process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  return loaded;
}

function isLocalHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

function parseArgs(argv: string[]): CliOptions {
  let env: TargetEnv = 'local';
  const sources: string[] = [];
  let all = false;
  let overwrite = false;
  let uploadOnly = false;
  let dataPath = '';

  for (const arg of argv) {
    if (arg.startsWith('--env=')) {
      const val = arg.slice('--env='.length);
      if (val !== 'local' && val !== 'production') {
        throw new Error(`Invalid --env="${val}". Use "local" or "production".`);
      }
      env = val;
    } else if (arg.startsWith('--source=')) {
      const raw = arg.slice('--source='.length);
      for (const s of raw.split(',')) {
        const trimmed = s.trim();
        if (trimmed) sources.push(trimmed);
      }
    } else if (arg === '--all') {
      all = true;
    } else if (arg === '--overwrite') {
      overwrite = true;
    } else if (arg === '--upload-only') {
      uploadOnly = true;
    } else if (arg.startsWith('--data-path=')) {
      dataPath = arg.slice('--data-path='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage: npx nx run extractor:backfill:<local|production> -- (--source=<s1,s2> | --all) [--overwrite] [--upload-only] [--data-path=<path>]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: "${arg}"`);
    }
  }

  if (!all && sources.length === 0) {
    throw new Error('Specify --source=<source> or --all.');
  }

  return { env, sources, all, overwrite, uploadOnly, dataPath };
}

function configureEnvironment(env: TargetEnv): void {
  const repoRoot = path.resolve(__dirname, '../../..');

  if (env === 'production') {
    const prodEnvPath = path.join(repoRoot, '.env.production');
    const prodVars = loadEnvFile(prodEnvPath, true);
    process.env.NODE_ENV = 'production';
    delete process.env.STORAGE_EMULATOR_HOST;

    const gcsBucket = prodVars ? prodVars.GCS_BUCKET : process.env.GCS_BUCKET;
    const databaseUrl = prodVars
      ? prodVars.DATABASE_URL
      : process.env.DATABASE_URL;

    if (!gcsBucket) {
      throw new Error(
        `GCS_BUCKET is required for --env=production (checked ${prodEnvPath}${prodVars ? '' : ' and environment'}).`
      );
    }
    if (!databaseUrl) {
      throw new Error(
        `DATABASE_URL is required for --env=production (checked ${prodEnvPath}${prodVars ? '' : ' and environment'}).`
      );
    }
    process.env.GCS_BUCKET = gcsBucket;
    process.env.DATABASE_URL = databaseUrl;

    const dbUrl = new URL(databaseUrl);
    if (isLocalHost(dbUrl.hostname)) {
      throw new Error(
        `Refusing to run --env=production against local Postgres host "${dbUrl.hostname}".`
      );
    }
    console.log(
      chalk.yellow(
        `[backfill] Target: PRODUCTION${prodVars ? ' (.env.production)' : ''} | GCS bucket: ${gcsBucket} | Postgres: ${dbUrl.hostname}:${dbUrl.port || '5432'}${dbUrl.pathname}`
      )
    );
  } else {
    const localEnvPath = path.join(repoRoot, '.env');
    loadEnvFile(localEnvPath);

    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Refusing to run --env=local while NODE_ENV=production is set. Pass --env=production explicitly.'
      );
    }
    if (process.env.STORAGE_DRIVER === 'gcs') {
      throw new Error(
        'Refusing to run --env=local while STORAGE_DRIVER=gcs is set. Pass --env=production explicitly.'
      );
    }
    if (process.env.DATABASE_URL) {
      const dbUrl = new URL(process.env.DATABASE_URL);
      if (!isLocalHost(dbUrl.hostname)) {
        throw new Error(
          `Refusing to run --env=local against non-local Postgres host "${dbUrl.hostname}". Pass --env=production explicitly.`
        );
      }
    }

    const bucket = process.env.GCS_BUCKET || 'openextract-raw-dev';
    const emulator = process.env.STORAGE_EMULATOR_HOST || 'http://127.0.0.1:4443';
    console.log(
      chalk.cyan(
        `[backfill] Target: LOCAL | GCS emulator: ${emulator} (${bucket}) | Postgres: 127.0.0.1:${process.env.POSTGRES_PORT || '5432'}/${process.env.POSTGRES_DB || 'openextract_dev'}`
      )
    );
  }
}

async function run(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  configureEnvironment(options.env);

  const repoRoot = path.resolve(__dirname, '../../..');
  const dataPath = path.resolve(
    repoRoot,
    options.dataPath || process.env.TESLA_DATA_LOCAL_PATH || '../tesla-data'
  );
  if (!fs.existsSync(dataPath)) {
    throw new Error(`Historical data directory not found: ${dataPath}`);
  }

  // Cargar extractores y clientes después de configurar el entorno destino
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const extractors: BaseExtractor[] = require('./extractors').default;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { getRawStorage, closeExtractorDb } = require('./lib');
  const storage = getRawStorage();

  const selected: BaseExtractor[] = options.all
    ? extractors.filter((e) => !e.config.disabled)
    : options.sources.map((source) => {
        const found = extractors.find((e) => e.config.source === source);
        if (!found) {
          throw new Error(`Extractor "${source}" not found.`);
        }
        return found;
      });

  console.log(
    `[backfill] Data path: ${dataPath} | Extractors: ${selected.length}`
  );

  const results: {
    source: string;
    region: string;
    uploaded: number;
    skipped: number;
    reindexed: boolean;
    error?: string;
  }[] = [];

  try {
    for (const extractor of selected) {
      const { region, topic, source, fileext, folders } = extractor.config;
      const downloadsDir = path.join(dataPath, ...folders, '_', source);
      const prefix = `${region}/${topic}/${source}`;

      console.log('');
      console.log(chalk.bold(`==> [${region}] ${source}`));

      let uploaded = 0;
      let skipped = 0;

      try {
        if (!fs.existsSync(downloadsDir)) {
          throw new Error(`Downloads folder not found: ${downloadsDir}`);
        }

        const entries = fs
          .readdirSync(downloadsDir)
          .filter((name) => !name.startsWith('.'))
          .sort();

        for (const entry of entries) {
          const fullPath = path.join(downloadsDir, entry);
          if (!fs.statSync(fullPath).isFile()) {
            continue;
          }

          let targetFileName: string | null = null;
          if (entry === '_other_data.json') {
            targetFileName = entry;
          } else if (entry.startsWith('_')) {
            continue;
          } else if (entry.endsWith(`.${fileext}`)) {
            const baseName = entry.slice(0, -(`.${fileext}`).length);
            const dateId = await extractor.resolveIdFromText(baseName);
            targetFileName = `${dateId.toString()}.${fileext}`;
          } else {
            continue;
          }

          const rawKey = `${prefix}/${targetFileName}`;
          if (!options.overwrite && (await storage.exists(rawKey))) {
            skipped++;
            continue;
          }

          const data = fs.readFileSync(fullPath);
          await storage.put(rawKey, data);
          uploaded++;
        }

        console.log(
          `    GCS: ${uploaded} uploaded, ${skipped} skipped (${prefix}/)`
        );

        if (!options.uploadOnly) {
          await extractor.reindex();
        }

        results.push({
          source,
          region,
          uploaded,
          skipped,
          reindexed: !options.uploadOnly,
        });
      } catch (err: any) {
        const message = err?.message || String(err);
        console.error(chalk.red(`    FAILED [${source}]: ${message}`));
        results.push({
          source,
          region,
          uploaded,
          skipped,
          reindexed: false,
          error: message,
        });
      }
    }
  } finally {
    await closeExtractorDb();
  }

  const failed = results.filter((r) => r.error);
  const totalUploaded = results.reduce((sum, r) => sum + r.uploaded, 0);
  const totalSkipped = results.reduce((sum, r) => sum + r.skipped, 0);

  console.log('');
  console.log(chalk.bold('=== Backfill Summary ==='));
  console.log(
    `OK: ${results.length - failed.length}/${results.length} | Uploaded: ${totalUploaded} | Skipped: ${totalSkipped}`
  );
  if (failed.length > 0) {
    console.error(chalk.red(`Failed (${failed.length}):`));
    for (const f of failed) {
      console.error(chalk.red(`  - ${f.region}/${f.source}: ${f.error}`));
    }
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(chalk.red('[backfill] Error:'), err?.message || err);
  process.exit(1);
});

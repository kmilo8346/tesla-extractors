# Tesla Extractors

Global automotive data extraction platform that downloads public vehicle registration files into Google Cloud Storage and persists structured datasets into PostgreSQL. See [PRODUCT.md](./PRODUCT.md) for the product vision and architecture rules.

## Local Development

### Prerequisites

- Node.js 20+
- Docker & Docker Compose

### 1. Start local dependencies

Running the extractor in development mode automatically starts the local GCS emulator (`fake-gcs-server`), PostgreSQL (`postgres:16-alpine`), their local web UIs (`pgweb` and `gcs-ui`), and applies pending SQL migrations:

```bash
npm install
npx nx serve extractor
```

You can also start all local services (including `pgweb`) directly with Docker Compose and run migrations manually:

```bash
docker compose up -d
npx nx db-migrate extractor
```

### 2. Run a single extractor (debug mode)

```bash
DEBUG_EXTRACTOR=smmt_model npx nx serve extractor
```

### 3. Backfill historical data

To upload raw files from a local `tesla-data` checkout into GCS and rebuild PostgreSQL tables via `reindex()`:

```bash
# Local environment (default configuration, refuses production variables)
npx nx backfill extractor -- --all
npx nx backfill extractor -- --source=smmt_model

# Production environment (loads .env.production and requires GCS_BUCKET + DATABASE_URL)
npx nx run extractor:backfill:production -- --all
```

Optional flags: `--overwrite`, `--upload-only`, `--data-path=../tesla-data`.

## Viewing Local Data

### PostgreSQL (`pgweb` & `psql`)

- **Web UI (`pgweb`):** included in `docker-compose.yml` and pre-connected to `tesla_extractors_dev`:
  ```bash
  docker compose up -d pgweb
  ```
  Open `http://127.0.0.1:8081` in your browser.
- **Connection URL (DBeaver, TablePlus, DataGrip, etc.):**
  ```text
  postgresql://postgres:postgres@127.0.0.1:5432/tesla_extractors_dev
  ```
- **CLI (`psql` via Docker):**
  ```bash
  docker exec -it tesla-extractors-postgres psql -U postgres -d tesla_extractors_dev
  ```

### Local GCS Storage (`gcs-ui` & HTTP API)

- **Web UI (`gcs-ui`):** included in `docker-compose.yml` (and auto-started in development) with inline preview and download for PDF, JSON, CSV, and binary files:
  ```bash
  docker compose up -d gcs-ui
  ```
  Open `http://127.0.0.1:8082` in your browser (override port with `GCS_UI_PORT`).
- **HTTP API:**
  ```bash
  curl "http://127.0.0.1:4443/storage/v1/b/tesla-data-dev/o"
  ```

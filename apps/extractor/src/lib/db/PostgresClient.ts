import { Pool } from 'pg';

const IDENT_REGEX = /^[a-z0-9_]+$/;
const INSERT_BATCH_SIZE = 500;

function assertIdent(value: string, label: string): string {
  if (!IDENT_REGEX.test(value)) {
    throw new Error(`Invalid SQL ${label} "${value}": must match ${IDENT_REGEX}`);
  }
  return `"${value}"`;
}

export interface ExtractorDb {
  replacePeriod(
    schema: string,
    table: string,
    periodFilter: Record<string, number>,
    rows: Record<string, unknown>[],
    fields?: string[]
  ): Promise<void>;
  insertRows(
    schema: string,
    table: string,
    rows: Record<string, unknown>[],
    fields?: string[]
  ): Promise<void>;
  truncateTable(schema: string, table: string): Promise<void>;
  close(): Promise<void>;
}

export class PostgresExtractorDb implements ExtractorDb {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async replacePeriod(
    schema: string,
    table: string,
    periodFilter: Record<string, number>,
    rows: Record<string, unknown>[],
    fields?: string[]
  ): Promise<void> {
    const qualifiedTable = `${assertIdent(schema, 'schema')}.${assertIdent(
      table,
      'table'
    )}`;
    const filterEntries = Object.entries(periodFilter);
    if (filterEntries.length === 0) {
      throw new Error('periodFilter must contain at least one column');
    }

    const whereClause = filterEntries
      .map(([col], idx) => `${assertIdent(col, 'column')} = $${idx + 1}`)
      .join(' AND ');
    const whereParams = filterEntries.map(([, val]) => val);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `DELETE FROM ${qualifiedTable} WHERE ${whereClause}`,
        whereParams
      );
      await this.insertRowsWithClient(client, qualifiedTable, rows, fields);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async insertRows(
    schema: string,
    table: string,
    rows: Record<string, unknown>[],
    fields?: string[]
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const qualifiedTable = `${assertIdent(schema, 'schema')}.${assertIdent(
      table,
      'table'
    )}`;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.insertRowsWithClient(client, qualifiedTable, rows, fields);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async truncateTable(schema: string, table: string): Promise<void> {
    const qualifiedTable = `${assertIdent(schema, 'schema')}.${assertIdent(
      table,
      'table'
    )}`;
    await this.pool.query(`TRUNCATE TABLE ${qualifiedTable}`);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private async insertRowsWithClient(
    client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
    qualifiedTable: string,
    rows: Record<string, unknown>[],
    fields?: string[]
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }

    const columns =
      fields && fields.length > 0
        ? fields
        : Array.from(
            rows.reduce((set, row) => {
              for (const key of Object.keys(row)) {
                set.add(key);
              }
              return set;
            }, new Set<string>())
          );
    if (columns.length === 0) {
      return;
    }

    const quotedColumns = columns
      .map((col) => assertIdent(col, 'column'))
      .join(', ');

    for (let offset = 0; offset < rows.length; offset += INSERT_BATCH_SIZE) {
      const batch = rows.slice(offset, offset + INSERT_BATCH_SIZE);
      const values: unknown[] = [];
      const rowPlaceholders: string[] = [];

      for (const row of batch) {
        const placeholders: string[] = [];
        for (const col of columns) {
          values.push(row[col] === undefined ? null : row[col]);
          placeholders.push(`$${values.length}`);
        }
        rowPlaceholders.push(`(${placeholders.join(', ')})`);
      }

      await client.query(
        `INSERT INTO ${qualifiedTable} (${quotedColumns}) VALUES ${rowPlaceholders.join(
          ', '
        )}`,
        values
      );
    }
  }
}

let defaultDb: ExtractorDb | null = null;

export function getExtractorDb(): ExtractorDb {
  if (defaultDb) {
    return defaultDb;
  }

  let connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'DATABASE_URL environment variable is required in production'
      );
    }
    const port = process.env.POSTGRES_PORT || '5432';
    const user = process.env.POSTGRES_USER || 'postgres';
    const password = process.env.POSTGRES_PASSWORD || 'postgres';
    const db = process.env.POSTGRES_DB || 'tesla_extractors_dev';
    connectionString = `postgresql://${encodeURIComponent(
      user
    )}:${encodeURIComponent(password)}@127.0.0.1:${port}/${encodeURIComponent(
      db
    )}`;
  }

  defaultDb = new PostgresExtractorDb(connectionString);
  return defaultDb;
}

export async function closeExtractorDb(): Promise<void> {
  if (defaultDb) {
    await defaultDb.close();
    defaultDb = null;
  }
}

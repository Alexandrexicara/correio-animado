import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Configure DATABASE_URL antes de preparar o banco.');
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined
});

const schemaPath = fileURLToPath(new URL('../../db/schema.sql', import.meta.url));
const seedPath = fileURLToPath(new URL('../../db/seed-animations.sql', import.meta.url));

try {
  const schema = await readFile(schemaPath, 'utf8');
  const seed = await readFile(seedPath, 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(schema);
    await client.query(seed);
    await client.query('COMMIT');
    console.log('Banco preparado: schema aplicado e catálogo inicial carregado.');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Falha ao preparar o banco:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

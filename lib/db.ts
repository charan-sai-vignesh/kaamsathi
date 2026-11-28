import { Pool } from "pg";

const g = globalThis as unknown as { _pool?: Pool };
type Row = Record<string, any>;

export const sql = () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing");
  g._pool ||= new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  const pool = g._pool;
  return (strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]> =>
    pool.query(strings.reduce((t, str, i) => t + "$" + i + str), values as unknown[]).then((r) => r.rows);
};

let ready: Promise<unknown> | null = null;
export function ensureSchema() {
  ready ||= (async () => {
    const q = sql();
    await q`CREATE TABLE IF NOT EXISTS jobs (
      id BIGINT PRIMARY KEY, owner TEXT NOT NULL, date TEXT NOT NULL, customer TEXT NOT NULL,
      work TEXT, labour INT DEFAULT 0, material INT DEFAULT 0, material_note TEXT, paid INT DEFAULT 0, due_date TEXT)`;
    await q`CREATE INDEX IF NOT EXISTS jobs_owner ON jobs(owner)`;
    await q`CREATE TABLE IF NOT EXISTS phones (
      owner TEXT NOT NULL, customer TEXT NOT NULL, phone TEXT NOT NULL, last_reminded TEXT,
      PRIMARY KEY (owner, customer))`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export const validOwner = (o: unknown): o is string =>
  typeof o === "string" && /^[0-9a-f-]{36}$/i.test(o);

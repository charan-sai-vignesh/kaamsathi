import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, sql, validOwner } from "@/lib/db";

const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

export async function GET(req: NextRequest) {
  const owner = req.headers.get("x-owner");
  if (!validOwner(owner)) return bad("bad owner");
  await ensureSchema();
  const q = sql();
  const jobs = await q`SELECT id, date, customer, work, labour, material, material_note AS "materialNote", paid, due_date AS "dueDate" FROM jobs WHERE owner = ${owner} ORDER BY id DESC LIMIT 500`;
  const ph = await q`SELECT customer, phone FROM phones WHERE owner = ${owner}`;
  return NextResponse.json({ jobs: jobs.map((j) => ({ ...j, id: Number(j.id) })), phones: Object.fromEntries(ph.map((p) => [p.customer, p.phone])) });
}

export async function POST(req: NextRequest) {
  const owner = req.headers.get("x-owner");
  if (!validOwner(owner)) return bad("bad owner");
  const b = await req.json();
  await ensureSchema();
  const q = sql();
  if (b.job) {
    const j = b.job;
    const n = (v: unknown) => Math.max(0, Math.min(10_000_000, Math.round(Number(v) || 0)));
    await q`INSERT INTO jobs (id, owner, date, customer, work, labour, material, material_note, paid, due_date)
      VALUES (${Number(j.id)}, ${owner}, ${String(j.date).slice(0, 10)}, ${String(j.customer).slice(0, 80)}, ${String(j.work ?? "").slice(0, 200)},
      ${n(j.labour)}, ${n(j.material)}, ${String(j.materialNote ?? "").slice(0, 200)}, ${n(j.paid)}, ${j.dueDate ? String(j.dueDate).slice(0, 10) : null})
      ON CONFLICT (id) DO NOTHING`;
  } else if (b.customer && typeof b.phone === "string") {
    const phone = b.phone.replace(/\D/g, "");
    if (phone.length < 10 || phone.length > 13) return bad("bad phone");
    await q`INSERT INTO phones (owner, customer, phone) VALUES (${owner}, ${String(b.customer).slice(0, 80)}, ${phone})
      ON CONFLICT (owner, customer) DO UPDATE SET phone = EXCLUDED.phone`;
  } else return bad("nothing to save");
  return NextResponse.json({ ok: true });
}

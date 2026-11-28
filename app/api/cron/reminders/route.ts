import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { sendWhatsApp } from "@/lib/twilio";

export const maxDuration = 300;
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await ensureSchema();
  const q = sql();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const rows = await q`
    SELECT j.owner, j.customer, SUM(j.labour + j.material - j.paid)::int AS due, MIN(j.due_date) AS next, p.phone, p.last_reminded
    FROM jobs j JOIN phones p ON p.owner = j.owner AND p.customer = j.customer
    GROUP BY j.owner, j.customer, p.phone, p.last_reminded
    HAVING SUM(j.labour + j.material - j.paid) > 0 AND MIN(j.due_date) <= ${today}
      AND (p.last_reminded IS NULL OR p.last_reminded < ${today})`;
  let sent = 0;
  for (const r of rows) {
    const body = `Namaste ${r.customer} ji, aapka ${inr(r.due)} baaki hai (date: ${r.next}). Kripya payment kar dein. Dhanyavaad 🙏 – KaamSathi`;
    if ((await sendWhatsApp(r.phone, body, { customer: r.customer, amount: inr(r.due), date: r.next })).ok) {
      await q`UPDATE phones SET last_reminded = ${today} WHERE owner = ${r.owner} AND customer = ${r.customer}`;
      sent++;
    }
  }
  return NextResponse.json({ due: rows.length, sent });
}

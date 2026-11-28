import { NextRequest, NextResponse } from "next/server";
import { sendWhatsApp } from "@/lib/twilio";

const hits = new Map<string, number[]>();

export async function POST(req: NextRequest) {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM;
  if (!sid || !token || !from) return NextResponse.json({ error: "Twilio not configured" }, { status: 500 });

  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 10) return NextResponse.json({ error: "Too many reminders, wait a minute" }, { status: 429 });
  hits.set(ip, [...recent, now]);

  const payload = await req.json();
  const { to, body } = payload;
  const digits = String(to ?? "").replace(/\D/g, "");
  const num = digits.length === 10 ? "91" + digits : digits;
  if (!/^\d{11,13}$/.test(num)) return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
  if (!body || typeof body !== "string" || body.length > 600) return NextResponse.json({ error: "Bad message" }, { status: 400 });

  const { customer, amount, date } = payload;
  const res = await sendWhatsApp(num, body, { customer: String(customer ?? ""), amount: String(amount ?? ""), date: String(date ?? "") });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 502 });
  return NextResponse.json({ ok: true });
}

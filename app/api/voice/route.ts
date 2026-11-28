import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;
const MODELS = ["gemini-3.5-flash", "gemini-flash-latest", "gemini-3.1-flash-lite", "gemini-3-flash-preview"];

export async function POST(req: NextRequest) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "Server key missing" }, { status: 500 });

  const { audio, mime, text, jobs } = await req.json();
  if (!audio && !text) return NextResponse.json({ error: "No input" }, { status: 400 });
  if (audio && audio.length > 6_000_000) return NextResponse.json({ error: "Audio too long" }, { status: 413 });

  const tz = "Asia/Kolkata";
  const today = new Date().toLocaleDateString("en-CA", { timeZone: tz });
  const day = new Date().toLocaleDateString("en-US", { weekday: "long", timeZone: tz });
  const prompt = `You are KaamSathi, a voice assistant for Indian electricians, plumbers, AC technicians etc.
Input is Hindi/Hinglish/any Indian language. Today is ${today} (${day}).
Decide intent:
- "log_job": worker describes a job done. Extract customer, work, labour (₹), material (₹ total), materialNote, paid (₹ received now), dueDate (YYYY-MM-DD if a promise date like "Friday" is said, else null).
- "payment": a customer paid money against old dues (customer, paid).
- "query": worker asks something (pending dues, earnings). Answer ONLY from this data: ${JSON.stringify(jobs ?? []).slice(0, 20000)}
Return JSON: {"intent","transcript","customer","work","labour","material","materialNote","paid","dueDate","reply"}.
"reply" = one short friendly sentence in the SAME language/script the worker used (Hinglish in Roman script if they spoke Hinglish), confirming what you recorded or answering the query. Use 0 for unknown numbers.`;

  const parts: unknown[] = [{ text: prompt }];
  if (audio) parts.push({ inline_data: { mime_type: mime || "audio/webm", data: audio } });
  else parts.push({ text: `Worker said: ${text}` });

  const body = JSON.stringify({
    contents: [{ parts }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
  });
  let data: any = null;
  for (const m of MODELS) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body,
        signal: AbortSignal.timeout(25000),
      });
      if (r.ok) { data = await r.json(); break; }
    } catch {}
  }
  if (!data) return NextResponse.json({ error: "AI busy, thodi der baad try karo" }, { status: 502 });
  try {
    const out = JSON.parse(data.candidates[0].content.parts[0].text);
    return NextResponse.json(out);
  } catch {
    return NextResponse.json({ error: "Could not understand, try again" }, { status: 422 });
  }
}

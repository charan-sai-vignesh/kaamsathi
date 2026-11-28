import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return NextResponse.json({ error: "no key" }, { status: 500 });
  const { text } = await req.json();
  if (!text || typeof text !== "string" || text.length > 500) return NextResponse.json({ error: "bad text" }, { status: 400 });
  try {
    const r = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text, target_language_code: "hi-IN", model: "bulbul:v3" }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return NextResponse.json({ error: "tts failed" }, { status: 502 });
    const d = await r.json();
    return NextResponse.json({ audio: d.audios?.[0] });
  } catch {
    return NextResponse.json({ error: "tts failed" }, { status: 502 });
  }
}

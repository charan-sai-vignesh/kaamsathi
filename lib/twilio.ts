// Sends a WhatsApp message. If TWILIO_CONTENT_SID is set, uses that approved template
// (variables: 1=customer, 2=amount, 3=date); otherwise sends free text (works only inside
// WhatsApp's 24h window on a paid sender, and is rejected on the trial sandbox).
export async function sendWhatsApp(
  phone: string, body: string, vars?: { customer: string; amount: string; date: string }
): Promise<{ ok: boolean; error?: string }> {
  const sid = process.env.TWILIO_ACCOUNT_SID!, token = process.env.TWILIO_AUTH_TOKEN!;
  const digits = phone.replace(/\D/g, "");
  const num = digits.length === 10 ? "91" + digits : digits;
  const form = new URLSearchParams({ From: process.env.TWILIO_WHATSAPP_FROM!, To: `whatsapp:+${num}` });
  if (process.env.TWILIO_CONTENT_SID && vars) {
    form.set("ContentSid", process.env.TWILIO_CONTENT_SID);
    form.set("ContentVariables", JSON.stringify({ "1": vars.customer, "2": vars.amount, "3": vars.date }));
  } else form.set("Body", body);
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    signal: AbortSignal.timeout(20000),
  });
  if (r.ok) return { ok: true };
  const d = await r.json().catch(() => ({}));
  return { ok: false, error: d.message || "Twilio error" };
}

"use client";
import { Fragment, useEffect, useRef, useState } from "react";

type Job = { id: number; date: string; customer: string; work: string; labour: number; material: number; materialNote: string; paid: number; dueDate: string | null };
type Card = { title: string; rows: [string, string][]; due?: string };
type Msg = { id: number; role: "me" | "ai"; text: string; card?: Card; share?: { text: string; customer: string }; typing?: boolean };

const KEY = "kaamsathi.jobs", PKEY = "kaamsathi.phones", OKEY = "kaamsathi.owner";
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
function owner() {
  try { let o = localStorage.getItem(OKEY); if (!o) { o = crypto.randomUUID(); localStorage.setItem(OKEY, o); } return o; } catch { return "00000000-0000-0000-0000-000000000000"; }
}
const post = (body: unknown) => fetch("/api/data", { method: "POST", headers: { "Content-Type": "application/json", "x-owner": owner() }, body: JSON.stringify(body) }).catch(() => {});
const HELLO: Msg = { id: 0, role: "ai", text: "Namaste! 🙏 Main KaamSathi hoon. Mic dabao aur apna kaam bolo — jaise: “Ramesh ke ghar AC repair kiya, 800 labour, 250 gas, 500 diye, baaki Friday.”" };

export default function Home() {
  const [tab, setTab] = useState<"chat" | "khata">("chat");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [msgs, setMsgs] = useState<Msg[]>([HELLO]);
  const [text, setText] = useState("");
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState("");
  const mr = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const jobsRef = useRef<Job[]>([]);
  jobsRef.current = jobs;

  useEffect(() => {
    try { setJobs(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch {}
    try { setPhones(JSON.parse(localStorage.getItem(PKEY) || "{}")); } catch {}
    fetch("/api/data", { headers: { "x-owner": owner() } }).then((r) => r.json()).then((d) => {
      if (d.jobs) { setJobs(d.jobs); try { localStorage.setItem(KEY, JSON.stringify(d.jobs)); } catch {} }
      if (d.phones) { setPhones(d.phones); try { localStorage.setItem(PKEY, JSON.stringify(d.phones)); } catch {} }
    }).catch(() => {});
    try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch {}
  }, []);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, tab]);

  const saveJobs = (j: Job[]) => { setJobs(j); try { localStorage.setItem(KEY, JSON.stringify(j)); } catch {} };
  const addMsg = (m: Omit<Msg, "id">) => { const id = Date.now() + Math.random(); setMsgs((x) => [...x, { ...m, id }]); return id; };
  const patch = (id: number, p: Partial<Msg>) => setMsgs((x) => x.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const browserSpeak = (t: string) => { try { const u = new SpeechSynthesisUtterance(t); u.lang = "hi-IN"; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} };
  const speak = async (t: string) => {
    try {
      const r = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
      const d = await r.json(); if (!d.audio) throw new Error();
      await new Audio("data:audio/wav;base64," + d.audio).play();
    } catch { browserSpeak(t); }
  };

  async function send(body: { audio?: string; mime?: string; text?: string }) {
    setBusy(true);
    const meId = addMsg({ role: "me", text: body.text ?? "🎤 Voice message…" });
    const aiId = addMsg({ role: "ai", text: "", typing: true });
    try {
      const r = await fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, jobs: jobsRef.current }) });
      const d = await r.json();
      if (d.error) { patch(aiId, { text: "⚠️ " + d.error, typing: false }); return; }
      if (d.transcript && body.audio) patch(meId, { text: "🎤 " + d.transcript });
      const today = ymd();
      let card: Card | undefined, share: Msg["share"];
      if (d.intent === "log_job" || d.intent === "payment") {
        const l = +d.labour || 0, m = +d.material || 0, p = +d.paid || 0;
        const job: Job = { id: Date.now(), date: today, customer: d.customer || "Unknown", work: d.intent === "payment" ? "Payment received" : d.work || "", labour: l, material: m, materialNote: d.materialNote || "", paid: p, dueDate: d.dueDate || null };
        saveJobs([job, ...jobsRef.current]); post({ job });
        const rows: [string, string][] = [["Customer", job.customer]];
        if (d.intent === "log_job") rows.push(["Kaam", job.work], ["Labour", inr(l)], ["Material", inr(m) + (job.materialNote ? ` (${job.materialNote})` : "")]);
        rows.push(["Mila", inr(p)]);
        if (job.dueDate) rows.push(["Payment date", job.dueDate]);
        card = { title: d.intent === "payment" ? "Payment note ho gaya" : "Job save ho gaya", rows, due: d.intent === "log_job" ? inr(l + m - p) : undefined };
        const lines = [`*KaamSathi – ${d.intent === "payment" ? "Payment receipt" : "Job record"}*`, ...rows.map(([k, v]) => `${k}: ${v}`)];
        if (card.due) lines.push(`Baaki: *${card.due}*`);
        share = { text: lines.join("\n"), customer: job.customer };
      } else if (d.reply) share = { text: d.reply, customer: "" };
      patch(aiId, { text: d.reply || "Samajh nahi aaya, dobara bolo.", card, share, typing: false });
      if (d.reply) speak(d.reply);
    } catch { patch(aiId, { text: "⚠️ Network problem, dobara try karo.", typing: false }); } finally { setBusy(false); }
  }

  async function toggleMic() {
    if (rec) { mr.current?.stop(); setRec(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const m = new MediaRecorder(stream); chunks.current = [];
      m.ondataavailable = (e) => chunks.current.push(e.data);
      m.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: m.mimeType });
        const b64 = await new Promise<string>((res) => { const f = new FileReader(); f.onload = () => res((f.result as string).split(",")[1]); f.readAsDataURL(blob); });
        send({ audio: b64, mime: m.mimeType.split(";")[0] });
      };
      m.start(); mr.current = m; setRec(true);
    } catch { addMsg({ role: "ai", text: "⚠️ Mic ki permission chahiye. Browser mein allow karo." }); }
  }

  const waOpen = (s: { text: string; customer: string }) => {
    const ph = phones[s.customer];
    window.open(`https://wa.me/${ph ? "91" + ph : ""}?text=${encodeURIComponent(s.text)}`, "_blank");
  };

  const due = (j: Job) => j.labour + j.material - j.paid;
  const byCust = Object.values(jobs.reduce<Record<string, { name: string; due: number; next: string | null }>>((a, j) => {
    const c = (a[j.customer] ||= { name: j.customer, due: 0, next: null });
    c.due += due(j); if (j.dueDate && (!c.next || j.dueDate < c.next)) c.next = j.dueDate; return a;
  }, {})).filter((c) => c.due > 0);
  const today = ymd();
  const earned = jobs.filter((j) => j.date.startsWith(today.slice(0, 7))).reduce((s, j) => s + j.paid, 0);
  const dueNow = byCust.filter((c) => c.next && c.next <= today);

  useEffect(() => {
    if (dueNow.length && "Notification" in window && Notification.permission === "granted") {
      const k = "kaamsathi.notified." + today;
      try { if (localStorage.getItem(k)) return; localStorage.setItem(k, "1"); } catch {}
      new Notification("KaamSathi: payment due", { body: dueNow.map((c) => `${c.name} ${inr(c.due)}`).join(", ") });
    }
  }, [dueNow.length, today]);

  const remindText = (c: { name: string; due: number; next: string | null }) =>
    `Namaste ${c.name} ji, aapka ${inr(c.due)} baaki hai${c.next ? ` (date: ${c.next})` : ""}. Kripya payment kar dein. Dhanyavaad 🙏 – KaamSathi`;
  const savePhone = (name: string) => {
    const digits = phoneInput.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (digits.length !== 10) return;
    const p = { ...phones, [name]: digits }; setPhones(p);
    try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch {}
    post({ customer: name, phone: digits }); setEditing(null);
  };

  const chips = ["Ramesh ka kitna pending hai?", "Is mahine kitna kamaya?", "Kis kis ka paisa baaki hai?"];

  return (
    <div className="app">
      <div className="head"><div className="logo">K</div><div><h1>KaamSathi</h1><small>Speak your work. KaamSathi remembers the rest.</small></div></div>
      <div className="tabs">
        <button className={"tab" + (tab === "chat" ? " on" : "")} onClick={() => setTab("chat")}>💬 Chat</button>
        <button className={"tab" + (tab === "khata" ? " on" : "")} onClick={() => setTab("khata")}>📒 Khata{byCust.length ? ` (${byCust.length})` : ""}</button>
      </div>

      {tab === "chat" ? (
        <>
          <div className="thread">
            {msgs.map((m) => (
              <div key={m.id} className={"row " + m.role}>
                <div className="bub">
                  {m.typing ? <span className="dots"><i /><i /><i /></span> : m.text}
                  {m.card && (
                    <div className="card"><div className="ct">✅ {m.card.title}</div>
                      <dl>{m.card.rows.map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>))}
                        {m.card.due && <><dt className="due">Baaki</dt><dd className="due">{m.card.due}</dd></>}</dl></div>
                  )}
                  {m.share && <div className="act"><button className="btn" onClick={() => waOpen(m.share!)}>📤 Send to WhatsApp{phones[m.share.customer] ? ` (${m.share.customer})` : ""}</button></div>}
                </div>
              </div>
            ))}
            <div ref={end} />
          </div>
          {msgs.length < 3 && <div className="chips">{chips.map((c) => <button key={c} className="chip" disabled={busy} onClick={() => send({ text: c })}>{c}</button>)}</div>}
          <form className="comp" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) { send({ text }); setText(""); } }}>
            <button type="button" className={"mic" + (rec ? " rec" : "")} onClick={toggleMic} disabled={busy} aria-label={rec ? "Stop recording" : "Start recording"}>{rec ? "⏹" : "🎤"}</button>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={rec ? "Sun raha hoon… bolna ho jaye to ⏹ dabao" : "Bolo ya type karo…"} />
            <button className="send" disabled={busy || !text.trim()} aria-label="Send">➤</button>
          </form>
        </>
      ) : (
        <div className="khata">
          <div className="stats">
            <div className="stat"><small>Is mahine kamaya</small><b>{inr(earned)}</b></div>
            <div className="stat"><small>Total pending</small><b>{inr(byCust.reduce((s, c) => s + c.due, 0))}</b></div>
          </div>
          {dueNow.length > 0 && <div className="banner">⏰ <b>Aaj / overdue:</b> {dueNow.map((c) => `${c.name} (${inr(c.due)})`).join(", ")}</div>}
          <h2>Pending payments</h2>
          {byCust.length === 0 && <div className="empty">Koi pending nahi 🎉</div>}
          {byCust.map((c) => (
            <div className="item" key={c.name}>
              <div><b>{c.name}</b><br /><small>{c.next ? `⏰ ${c.next}` : "No date"}{phones[c.name] ? ` · 📞 ${phones[c.name]}` : ""}</small>
                {editing === c.name && (
                  <div className="act"><input autoFocus inputMode="numeric" value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} placeholder="WhatsApp number" />
                    <button className="btn" onClick={() => savePhone(c.name)}>Save</button><button className="btn alt" onClick={() => setEditing(null)}>✕</button></div>
                )}
              </div>
              <div style={{ textAlign: "right" }}><b>{inr(c.due)}</b>
                <div className="act" style={{ justifyContent: "flex-end" }}>
                  <button className="btn alt" onClick={() => { setPhoneInput(phones[c.name] || ""); setEditing(c.name); }}>📞</button>
                  <button className="btn" onClick={() => waOpen({ text: remindText(c), customer: c.name })}>Remind</button>
                </div></div>
            </div>
          ))}
          <h2>Recent jobs</h2>
          {jobs.length === 0 && <div className="empty">Abhi koi job nahi. Chat mein bolo!</div>}
          {jobs.slice(0, 15).map((j) => (
            <div className="item" key={j.id}><div><b>{j.customer}</b> — {j.work}<br /><small>{j.date} · Labour {inr(j.labour)} · Material {inr(j.material)} · Paid {inr(j.paid)}</small></div></div>
          ))}
        </div>
      )}
    </div>
  );
}

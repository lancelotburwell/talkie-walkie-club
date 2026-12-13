// Sign-up for the current walk, with a limit. Runs on Vercel as a serverless function.
// Needs the environment variable MAILERLITE_API_KEY (set in Vercel, never in this repo).
// Without it, it answers 503 and the page falls back to MailerLite's own form endpoint.
//
// GET  /api/signup        -> { count, cap, full }
// GET  /api/signup?k=KEY  -> also { me: { name, roles } } for a personal link (never the email)
// POST /api/signup  { mode: "join" | "next", name, email | key, roles, days, about, language } -> { status, key }
//   key: everyone gets a random code (MailerLite field "key"). Emails link to talkiewalkie.club/?k={$key},
//   and the page remembers it, so people who signed up once don't type their name and email again.
//   join: the first CAP people go to the "in" group (MailerLite emails "you're in"),
//         everyone after that to the "waitlist" group (MailerLite emails "sorry, it's full").
//   next: just "walk updates" (MailerLite emails "you're on the list").

const WALK = "2026-12-18/20";       // same as CONFIG.walk.id in index.html
const DAYS = ["fri", "sat", "sun"]; // days people can tick (same as CONFIG.walk.days); [] = one fixed date
const CAP = 18;                     // spots for this walk (8 for one fixed date; higher while people pick days)
const GROUP_UPDATES = "206146828697077266"; // walk updates (everyone)
const GROUP_IN = "206758957720536455";      // 19 dec: in
const GROUP_WAIT = "206758958461879716";    // 19 dec: waitlist

const API = "https://connect.mailerlite.com/api";
const crypto = require("crypto");

// Optional: push message to Lancelot's phone (ntfy app) for each sign-up.
// NTFY_TOPIC is set in Vercel, not here, so nobody else can read the topic.
async function notify(title, message) {
  if (!process.env.NTFY_TOPIC) return;
  try {
    await fetch("https://ntfy.sh/" + process.env.NTFY_TOPIC, {
      method: "POST",
      headers: { Title: title, Tags: "walking" },
      body: message,
    });
  } catch (e) {}
}

async function ml(path, options = {}) {
  const r = await fetch(API + path, {
    ...options,
    headers: {
      Authorization: "Bearer " + process.env.MAILERLITE_API_KEY,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });
  let json = {};
  try { json = await r.json(); } catch (e) {}
  return { ok: r.ok, status: r.status, json };
}

// find a subscriber by their personal code (everyone is in "walk updates")
async function findByKey(key) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(String(key || ""))) return null;
  let cursor = "";
  for (let i = 0; i < 20; i++) {
    const r = await ml("/groups/" + GROUP_UPDATES + "/subscribers?limit=100" + (cursor ? "&cursor=" + cursor : ""));
    if (!r.ok) throw new Error("key lookup failed: " + r.status);
    const hit = (r.json.data || []).find(s => (s.fields || {}).key === key);
    if (hit) return hit;
    cursor = r.json.meta && r.json.meta.next_cursor;
    if (!cursor) return null;
  }
  return null;
}

async function countIn() {
  const r = await ml("/groups/" + GROUP_IN + "/subscribers?filter[status]=active&limit=100");
  if (!r.ok) throw new Error("count failed: " + r.status);
  return (r.json.data || []).length;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.MAILERLITE_API_KEY) return res.status(503).json({ ok: false, fallback: true });

  try {
    if (req.method === "GET") {
      const count = await countIn();
      const out = { ok: true, count, cap: CAP, full: count >= CAP };
      const k = (req.query || {}).k;
      if (k) {
        const s = await findByKey(k);
        out.me = s && s.status === "active" ? { name: (s.fields || {}).name || "", roles: (s.fields || {}).roles || "" } : null;
      }
      return res.status(200).json(out);
    }
    if (req.method !== "POST") return res.status(405).json({ ok: false });

    let d = req.body || {};
    if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { d = {}; } }

    // honeypot: real people never fill this hidden field
    if (d.company) return res.status(200).json({ ok: true, status: d.mode === "next" ? "next" : "in" });

    let email = String(d.email || "").trim().toLowerCase();
    let known = null;
    if (d.key) {
      known = await findByKey(d.key);
      if (!known) return res.status(400).json({ ok: false, error: "key" });
      email = known.email;
    }
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: "email" });
    }
    const name = (String(d.name || "").trim() || (known && (known.fields || {}).name) || "").slice(0, 60);
    const roles = String(d.roles || "").trim().slice(0, 200);
    const days = String(d.days || "").split(",").map(s => s.trim()).filter(s => DAYS.includes(s)).join(", ");
    const about = String(d.about || "").replace(/\s+/g, " ").trim().slice(0, 200);   // one sentence, shared only with the others on the walk
    const language = d.language === "de" ? "de" : "en";

    // personal code: keep the one they have, or make one
    const existing = await ml("/subscribers/" + encodeURIComponent(email));   // full record, with groups
    const key = (existing.ok && ((existing.json.data || {}).fields || {}).key) || crypto.randomBytes(16).toString("base64url");

    if (d.mode === "next") {
      const fields = { language, key };
      if (name) fields.name = name;
      const r = await ml("/subscribers", { method: "POST", body: JSON.stringify({ email, fields, groups: [GROUP_UPDATES] }) });
      if (!r.ok) throw new Error("next failed: " + r.status);
      await notify("next date list", (name || "someone") + " wants to hear about the next walk");
      return res.status(200).json({ ok: true, status: "next", key });
    }

    if (!name) return res.status(400).json({ ok: false, error: "name" });
    if (DAYS.length && !days) return res.status(400).json({ ok: false, error: "days" });

    // someone already in stays in; everyone else gets a spot while there are spots
    const groups = existing.ok ? ((existing.json.data || {}).groups || []).map(g => String(g.id)) : [];
    const status = groups.includes(GROUP_IN) || (await countIn()) < CAP ? "in" : "waitlist";

    const fields = { name, roles, days, about, language, key, walk: status === "in" ? WALK : WALK + " waitlist" };
    const r = await ml("/subscribers", {
      method: "POST",
      body: JSON.stringify({ email, fields, groups: [GROUP_UPDATES, status === "in" ? GROUP_IN : GROUP_WAIT] }),
    });
    if (!r.ok) throw new Error("join failed: " + r.status);
    if (status === "in") {
      const n = await countIn().catch(() => null);
      await notify("new sign-up", name + " is in" + (n ? " (" + n + " of " + CAP + ")" : "") + (roles ? " - " + roles : "") + (days ? " - " + days : "") + (about ? "\n" + about : ""));
    } else {
      await notify("waitlist", name + " is on the waitlist" + (roles ? " - " + roles : ""));
    }
    return res.status(200).json({ ok: true, status, key });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ ok: false });
  }
};

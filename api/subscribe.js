// Adds an email to MailerLite. Runs on Vercel as a serverless function.
// Needs the environment variable MAILERLITE_API_KEY (set in Vercel, never in this repo).
// Optional: MAILERLITE_GROUP_ID to put new subscribers into a group.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });

  let data = req.body || {};
  if (typeof data === "string") { try { data = JSON.parse(data); } catch { data = {}; } }

  // honeypot: real people never fill this hidden field
  if (data.company) return res.status(200).json({ ok: true });

  const email = String(data.email || "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false });
  }
  if (!process.env.MAILERLITE_API_KEY) return res.status(500).json({ ok: false });

  const body = { email };
  if (process.env.MAILERLITE_GROUP_ID) body.groups = [process.env.MAILERLITE_GROUP_ID];

  try {
    const r = await fetch("https://connect.mailerlite.com/api/subscribers", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Bearer " + process.env.MAILERLITE_API_KEY
      },
      body: JSON.stringify(body)
    });
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok });
  } catch {
    return res.status(502).json({ ok: false });
  }
}

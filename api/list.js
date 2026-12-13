// Private sign-up list for Lancelot: /api/list?k=<secret>
// The secret is LIST_KEY in Vercel (falls back to NTFY_TOPIC). Reads MailerLite live, stores nothing.

const GROUP_UPDATES = "206146828697077266"; // walk updates (everyone)
const GROUP_IN = "206758957720536455";      // 19 dec: in
const GROUP_WAIT = "206758958461879716";    // 19 dec: waitlist
const CAP = 18;
const WALK_NAME = "fri 18, sat 19 or sun 20 december, 14:00";
const DAYS = ["fri", "sat", "sun"];

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function group(id) {
  let out = [], cursor = "";
  for (let i = 0; i < 10; i++) {
    const r = await fetch("https://connect.mailerlite.com/api/groups/" + id + "/subscribers?filter[status]=active&limit=100" + (cursor ? "&cursor=" + cursor : ""), {
      headers: { Authorization: "Bearer " + process.env.MAILERLITE_API_KEY, Accept: "application/json" },
    });
    if (!r.ok) throw new Error("group " + r.status);
    const j = await r.json();
    out = out.concat(j.data || []);
    cursor = j.meta && j.meta.next_cursor;
    if (!cursor) break;
  }
  return out.sort((a, b) => String(a.subscribed_at || a.created_at).localeCompare(String(b.subscribed_at || b.created_at)));
}

function table(rows, numbered) {
  if (!rows.length) return '<p class="none">nobody yet</p>';
  return "<table><tr>" + (numbered ? "<th>#</th>" : "") + "<th>name</th><th>roles</th><th>email</th><th>lang</th><th>when</th></tr>" +
    rows.map((s, i) => {
      const f = s.fields || {};
      const when = String(s.subscribed_at || s.created_at || "").slice(5, 16);
      return "<tr>" + (numbered ? "<td>" + (i + 1) + "</td>" : "") +
        "<td><b>" + esc(f.name) + "</b>" + (f.days ? ' <span class="d">' + esc(f.days) + "</span>" : "") + (f.about ? '<span class="about">' + esc(f.about) + "</span>" : "") + "</td><td>" + esc(f.roles) + "</td>" +
        '<td><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + "</a></td><td>" + esc(f.language) + "</td><td>" + esc(when) + "</td></tr>";
    }).join("") + "</table>";
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const key = process.env.LIST_KEY || process.env.NTFY_TOPIC;
  if (!key || !process.env.MAILERLITE_API_KEY || (req.query || {}).k !== key) return res.status(404).send("not found");

  try {
    const [inn, wait, all] = await Promise.all([group(GROUP_IN), group(GROUP_WAIT), group(GROUP_UPDATES)]);
    const next = all.filter(s => !(s.fields || {}).walk);
    const emails = list => esc(list.map(s => s.email).join(", "));
    const count = {};
    inn.forEach(s => String((s.fields || {}).roles || "").split(",").map(r => r.trim()).filter(Boolean).forEach(r => { count[r] = (count[r] || 0) + 1; }));
    const dayCount = DAYS.map(d => d + " " + inn.filter(s => String((s.fields || {}).days || "").includes(d)).length).join(" · ");
    const roles = Object.keys(count).sort((a, b) => count[b] - count[a]).map(r => r + " " + count[r]).join(" · ");

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>sign-ups · talkie walkie club</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:0;padding:20px;background:#e9e8e3;color:#222;text-transform:lowercase}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;padding:6px 10px;background:#f0a900;display:inline-block}
h2.w{background:#e5508f;color:#fff}h2.n{background:#fff}
.sub{color:#666;margin:0 0 4px}table{border-collapse:collapse;width:100%;background:#fff}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}th{font-weight:600;color:#666;font-size:13px}
td a{color:#222;text-transform:none}.d{background:#f0a900;padding:1px 5px;font-size:13px;white-space:nowrap}.about{display:block;color:#555;text-transform:none;margin-top:2px}.none{color:#888}details{margin-top:8px;font-size:13px;color:#555}details p{text-transform:none;word-break:break-all}
@media(max-width:600px){th:nth-child(n+5),td:nth-child(n+5){display:none}table{font-size:14px}}
</style></head><body>
<h1>talkie walkie club · sign-ups</h1>
<p class="sub">${esc(WALK_NAME)} · <b>${inn.length} of ${CAP}</b> in · ${wait.length} on the waitlist</p>
${DAYS.length ? '<p class="sub"><b>can make: ' + esc(dayCount) + "</b></p>" : ""}
${roles ? '<p class="sub">roles: ' + esc(roles) + "</p>" : ""}
<h2>in</h2>${table(inn, true)}
${inn.length ? "<details><summary>copy all emails</summary><p>" + emails(inn) + "</p></details>" : ""}
<h2 class="w">waitlist</h2>${table(wait, true)}
${wait.length ? "<details><summary>copy all emails</summary><p>" + emails(wait) + "</p></details>" : ""}
<h2 class="n">next date list</h2>${table(next, false)}
${next.length ? "<details><summary>copy all emails</summary><p>" + emails(next) + "</p></details>" : ""}
</body></html>`);
  } catch (e) {
    console.error(e);
    res.status(502).send("couldn't reach mailerlite, try again");
  }
};

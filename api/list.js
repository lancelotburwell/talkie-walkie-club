// Private overview for Lancelot: /api/list?k=<secret>
// The secret is LIST_KEY in Vercel (falls back to NTFY_TOPIC). Reads MailerLite live, stores nothing.
// Shows: how many can make each day (and whether a day can go ahead), the last email's opens and clicks,
// roles, sentences, who hasn't answered yet, and copyable email lists per day.

const GROUP_UPDATES = "206146828697077266"; // walk updates (everyone)
const GROUP_IN = "206758957720536455";      // 19 dec: in
const GROUP_WAIT = "206758958461879716";    // 19 dec: waitlist
const CAP = 18;
const WALK_NAME = "fri 18, sat 19 or sun 20 december, 14:00";
const DAYS = [{ id: "fri", label: "fri 18 dec" }, { id: "sat", label: "sat 19 dec" }, { id: "sun", label: "sun 20 dec" }]; // [] = one fixed date
const MIN = 3;   // a walk goes ahead with 3+
const GROUP = 6; // groups of up to six

const API = "https://connect.mailerlite.com/api";
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const get = path => fetch(API + path, { headers: { Authorization: "Bearer " + process.env.MAILERLITE_API_KEY, Accept: "application/json" } });

async function group(id) {
  let out = [], cursor = "";
  for (let i = 0; i < 10; i++) {
    const r = await get("/groups/" + id + "/subscribers?filter[status]=active&limit=100" + (cursor ? "&cursor=" + cursor : ""));
    if (!r.ok) throw new Error("group " + r.status);
    const j = await r.json();
    out = out.concat(j.data || []);
    cursor = j.meta && j.meta.next_cursor;
    if (!cursor) break;
  }
  return out.sort((a, b) => String(a.subscribed_at || a.created_at).localeCompare(String(b.subscribed_at || b.created_at)));
}

// the most recent campaign that went out, with its opens and clicks (null if none or on error)
async function lastCampaign() {
  try {
    const r = await get("/campaigns?filter[status]=sent&limit=25");
    if (!r.ok) return null;
    const list = (await r.json()).data || [];
    list.sort((a, b) => String(b.scheduled_for || b.created_at).localeCompare(String(a.scheduled_for || a.created_at)));
    const c = list[0];
    if (!c) return null;
    const e = (c.emails || [])[0] || {};
    const s = c.stats || e.stats || {};
    return { name: c.name, subject: e.subject, when: String(c.scheduled_for || "").slice(5, 16), sent: s.sent || 0, opens: s.opens_count || 0, clicks: s.clicks_count || 0 };
  } catch (e) { return null; }
}

const f = s => s.fields || {};
const hasDay = (s, d) => String(f(s).days || "").split(",").map(x => x.trim()).includes(d);

function table(rows, numbered) {
  if (!rows.length) return '<p class="none">nobody yet</p>';
  return "<table><tr>" + (numbered ? "<th>#</th>" : "") + "<th>name</th><th>roles</th><th>email</th><th>when</th></tr>" +
    rows.map((s, i) => {
      const when = String(s.subscribed_at || s.created_at || "").slice(5, 16);
      return "<tr>" + (numbered ? "<td>" + (i + 1) + "</td>" : "") +
        "<td><b>" + esc(f(s).name) + "</b>" + (f(s).days ? ' <span class="d">' + esc(f(s).days) + "</span>" : "") +
        (f(s).about ? '<span class="about">“' + esc(f(s).about) + "”</span>" : "") + "</td><td>" + esc(f(s).roles) + "</td>" +
        '<td><a href="mailto:' + esc(s.email) + '">' + esc(s.email) + "</a></td><td>" + esc(when) + "</td></tr>";
    }).join("") + "</table>";
}

const copy = (label, list) => list.length ? "<details><summary>copy emails: " + esc(label) + "</summary><p>" + esc(list.map(s => s.email).join(", ")) + "</p></details>" : "";

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const key = process.env.LIST_KEY || process.env.NTFY_TOPIC;
  if (!key || !process.env.MAILERLITE_API_KEY || (req.query || {}).k !== key) return res.status(404).send("not found");

  try {
    const [inn, wait, all, camp] = await Promise.all([group(GROUP_IN), group(GROUP_WAIT), group(GROUP_UPDATES), lastCampaign()]);
    const answered = new Set(inn.concat(wait).map(s => s.id));
    const rest = all.filter(s => !answered.has(s.id));

    // days: who can make which, and what that means
    const days = DAYS.map(d => {
      const people = inn.filter(s => hasDay(s, d.id));
      const n = people.length;
      const state = n >= MIN ? (n > GROUP ? "can go ahead · " + Math.ceil(n / GROUP) + " groups" : "can go ahead") : (MIN - n) + " more needed";
      return { ...d, people, n, state, ok: n >= MIN };
    });
    const best = days.reduce((m, d) => (d.n > (m ? m.n : 0) ? d : m), null);

    const roleCount = {};
    inn.forEach(s => String(f(s).roles || "").split(",").map(r => r.trim()).filter(Boolean).forEach(r => { roleCount[r] = (roleCount[r] || 0) + 1; }));
    const roles = Object.keys(roleCount).sort((a, b) => roleCount[b] - roleCount[a]);
    const sentences = inn.filter(s => f(s).about).length;
    const now = new Date().toLocaleString("en-GB", { timeZone: "Europe/Zurich", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

    const dayTiles = days.map(d => `<div class="tile${d.ok ? " ok" : ""}${best && d === best && d.n ? " best" : ""}">
  <p class="lbl">${esc(d.label)}${best && d === best && d.n ? " · most people" : ""}</p>
  <p class="big">${d.n}</p>
  <div class="bar"><i style="width:${Math.min(100, Math.round(d.n / GROUP * 100))}%"></i><b style="left:${Math.round(MIN / GROUP * 100)}%"></b></div>
  <p class="st">${esc(d.state)}</p>
  <p class="who">${d.people.map(s => esc(f(s).name)).join(", ") || "&nbsp;"}</p>
</div>`).join("");

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.status(200).send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>overview · talkie walkie club</title>
<style>
body{font:15px/1.4 system-ui,sans-serif;margin:0;padding:20px;background:#e9e8e3;color:#222;text-transform:lowercase;max-width:980px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;padding:6px 10px;background:#f0a900;display:inline-block}
h2.w{background:#e5508f;color:#fff}h2.n{background:#fff}
.sub{color:#666;margin:0 0 4px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:16px 0 0}
.tile{background:#fff;padding:12px 14px;border-radius:2px;border-top:4px solid #bdbab2}
.tile.ok{border-top-color:#2e7d32}.tile.best{box-shadow:0 0 0 2px #f0a900}
.tile p{margin:0}.lbl{font-size:13px;color:#666;font-weight:600}.big{font-size:34px;font-weight:700;line-height:1.1;margin:4px 0 6px !important}
.st{font-size:13px;font-weight:600}.tile.ok .st{color:#2e7d32}.who{font-size:13px;color:#555;margin-top:6px !important}
.bar{position:relative;height:6px;background:#eee;border-radius:3px;margin:0 0 6px}.bar i{display:block;height:100%;background:#f0a900;border-radius:3px}
.bar b{position:absolute;top:-3px;width:2px;height:12px;background:#222}
.stat .big{font-size:26px}
.note{font-size:13px;color:#666;margin:6px 0 0}
table{border-collapse:collapse;width:100%;background:#fff}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}th{font-weight:600;color:#666;font-size:13px}
td a{color:#222;text-transform:none}.d{background:#f0a900;padding:1px 5px;font-size:13px;white-space:nowrap}.about{display:block;color:#555;text-transform:none;margin-top:2px}
.none{color:#888}details{margin-top:8px;font-size:13px;color:#555}details p{text-transform:none;word-break:break-all;background:#fff;padding:8px}
.chips span{display:inline-block;background:#fff;padding:3px 8px;margin:0 6px 6px 0;font-size:14px}
@media(max-width:600px){th:nth-child(n+4),td:nth-child(n+4){display:none}table{font-size:14px}}
</style></head><body>
<h1>talkie walkie club · overview</h1>
<p class="sub">${esc(WALK_NAME)} · updated ${esc(now)} · <a href="">refresh</a></p>

${DAYS.length ? `<div class="tiles">${dayTiles}</div>
<p class="note">a day can go ahead with ${MIN}+ people (black line), groups of up to ${GROUP}. once a day has enough, fix it: set the date on the site and email those people the meeting point.</p>` : ""}

<div class="tiles">
  <div class="tile stat"><p class="lbl">signed up</p><p class="big">${inn.length}</p><p class="st">of ${CAP} spots${wait.length ? " · " + wait.length + " waitlist" : ""}</p></div>
  <div class="tile stat"><p class="lbl">not answered yet</p><p class="big">${rest.length}</p><p class="st">of ${all.length} on the list</p></div>
  <div class="tile stat"><p class="lbl">wrote a sentence</p><p class="big">${sentences}</p><p class="st">of ${inn.length} signed up</p></div>
  ${camp ? `<div class="tile stat"><p class="lbl">last email · ${esc(camp.when)}</p><p class="big">${camp.opens} / ${camp.sent}</p><p class="st">opened · ${camp.clicks} clicked</p><p class="who">${esc(camp.subject || camp.name)}</p></div>` : ""}
</div>

${roles.length ? '<h2 class="n">roles</h2><p class="chips">' + roles.map(r => "<span>" + esc(r) + " <b>" + roleCount[r] + "</b></span>").join("") + "</p>" : ""}

<h2>signed up</h2>${table(inn, true)}
${DAYS.map(d => copy(d.label, inn.filter(s => hasDay(s, d.id)))).join("")}
${copy("everyone signed up", inn)}

${wait.length ? '<h2 class="w">waitlist</h2>' + table(wait, true) + copy("waitlist", wait) : ""}

<h2 class="n">not answered yet</h2>${table(rest, false)}
${copy("not answered yet", rest)}
</body></html>`);
  } catch (e) {
    console.error(e);
    res.status(502).send("couldn't reach mailerlite, try again");
  }
};

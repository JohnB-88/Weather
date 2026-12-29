// The key below is Supabase's publishable key. It is meant to be public; all data access is checked on the server.
const URL_ = "https://hohsakqrqlmcviaalvcb.supabase.co", KEY = "sb_publishable_WS9ipm-DjxAUioErhtsFpg_sutGWYjY";
const auth = supabase.createClient(URL_, KEY).auth;
const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (u) => /^https:\/\//.test(u ?? "") ? esc(u) : "#";
const icon = (n) => `<svg class="i" aria-hidden="true"><use href="#${n}"/></svg>`;
const n0 = (v) => v == null ? "--" : Math.round(v);

async function api(action, body = {}) {
  const { data } = await auth.getSession();
  const r = await fetch(`${URL_}/functions/v1/weather`, {
    method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ action, ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Can't reach the weather server. Try again in a minute."), { status: r.status });
  return j;
}

// Every block says how old its numbers are.
function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`;
}
function fresh(copy, source, when = copy?.fetched_at) {
  if (!when) return `<p class="bad">${source} isn't answering right now.</p>`;
  return copy.stale ? `<p class="bad">Out of date: last update from ${source} was ${ago(when)}.</p>` : `<p class="soft">Updated ${ago(when)} from ${source}</p>`;
}

const SKY = [[[0, 1], "Clear", "sun"], [[2], "Partly cloudy", "cloud"], [[3], "Overcast", "cloud"], [[45, 48], "Fog", "fog"], [[51, 53, 55, 56, 57], "Drizzle", "rain"],
  [[61, 63, 80, 81], "Rain", "rain"], [[65, 82], "Heavy rain", "rain"], [[66, 67], "Freezing rain", "rain"], [[71, 73, 77, 85], "Snow", "snow"], [[75, 86], "Heavy snow", "snow"], [[95, 96, 99], "Thunderstorms", "storm"]];
const sky = (code, day = 1) => { const [, label, ic] = SKY.find(([c]) => c.includes(code)) ?? [0, "Unknown", "cloud"]; return { label, icon: ic === "sun" && !day ? "moon" : ic }; };
const compass = (d) => d == null ? "" : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(d / 45) % 8];
// Forecast times are already local to the place, with no offset, so read them as plain text and never convert them.
const hourOf = (t) => { const h = +t.slice(11, 13); return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
const dayOf = (t) => new Date(t + "T12:00").toLocaleDateString("en-US", { weekday: "short" });

// ---- Maps ----
let timers = [], maps = [];
function clear() { timers.forEach(clearInterval); maps.forEach((m) => m.remove()); timers = []; maps = []; $("#tip").hidden = true; }
function makeMap(el, center, zoom) {
  const map = L.map(el, { scrollWheelZoom: false, minZoom: 3, maxZoom: 11 }).setView(center, zoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  maps.push(map);
  return map;
}
// The last 50 minutes of US radar in 10-minute steps.
function radar(map, label, button) {
  const mins = [50, 40, 30, 20, 10, 0];
  const make = () => mins.map((m) => L.tileLayer(`https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913${m ? `-m${m}m` : ""}/{z}/{x}/{y}.png?t=${Math.floor(Date.now() / 300000)}`, { opacity: 0, attribution: "Radar: NWS via Iowa State" }).addTo(map));
  let frames = make(), at = 5, playing = false;
  const show = (i) => { at = i; frames.forEach((f, k) => f.setOpacity(k === i ? 0.65 : 0)); label.textContent = mins[i] ? `${mins[i]} min ago` : "Latest radar"; };
  button.onclick = () => { playing = !playing; button.textContent = playing ? "Pause" : "Play last 50 min"; if (!playing) show(5); };
  show(5);
  timers.push(setInterval(() => playing && show((at + 1) % 6), 700));
  timers.push(setInterval(() => { frames.forEach((f) => f.remove()); frames = make(); show(at); }, 300000));
}
const RADAR = `<div class="row"><button id="play" type="button">Play last 50 min</button><span id="when" class="soft"></span></div><div id="map" class="map"></div>`;

// ---- Sign in ----
function signIn(joining = new URLSearchParams(location.search).has("invite"), message = "") {
  clear(); $("#nav").hidden = true;
  main.innerHTML = `<div class="band" style="max-width:480px"><h1>Storm crew weather</h1><p>Your local weather, John's station and the big storms, for friends only.</p>
  <form id="f">${joining ? `<label>Invite code<input id="code" autocomplete="off" autocapitalize="characters" required></label><label>Your name<input id="name" maxlength="40" autocomplete="name" required></label>` : ""}
  <label>Email<input id="email" type="email" autocomplete="email" required></label>
  <label>Password<input id="password" type="password" minlength="8" autocomplete="${joining ? "new-password" : "current-password"}" required></label>
  <p id="msg" class="bad" role="alert"></p><div class="row"><button class="go">${joining ? "Join" : "Sign in"}</button><button type="button" id="swap">${joining ? "I have an account" : "I have an invite"}</button></div></form></div>`;
  $("#msg").textContent = message;
  if (joining) $("#code").value = new URLSearchParams(location.search).get("invite") ?? "";
  $("#swap").onclick = () => signIn(!joining);
  $("#f").onsubmit = async (e) => {
    e.preventDefault();
    const go = $("#f .go"), email = $("#email").value.trim(), password = $("#password").value;
    go.disabled = true; $("#msg").textContent = "";
    try {
      if (joining) await api("join", { code: $("#code").value, name: $("#name").value, email, password });
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) throw new Error("That email and password don't match.");
      history.replaceState(null, "", location.pathname + location.hash);
      route();
    } catch (err) { $("#msg").textContent = err.message; go.disabled = false; }
  };
}

// ---- Warnings ----
const ALERTS = { tornado: "Tornado warnings", thunderstorm: "Severe thunderstorm warnings", flood: "Flash flood warnings", winter: "Blizzard, ice and snow warnings", tropical: "Hurricane and tropical storm warnings", wind: "Damaging wind warnings", watch: "Tornado, storm and hurricane watches" };
// End times carry the affected place's own UTC offset, so read the clock straight from the text.
function until(ends) {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(ends ?? "");
  return m ? ` until ${dayOf(m[1])} ${m[2] % 12 || 12}:${m[3]} ${m[2] < 12 ? "AM" : "PM"}` : "";
}
const stillOn = (a) => a.kind && (!a.ends || Date.parse(a.ends) > Date.now());
// Most urgent first: the order of ALERTS.
const ranked = (list) => (list ?? []).filter(stillOn).sort((a, b) => Object.keys(ALERTS).indexOf(a.kind) - Object.keys(ALERTS).indexOf(b.kind));
const banner = (a, where) => {
  const head = `<b>${esc(a.event)}</b> <span>${esc(where)}${esc(until(a.ends))}</span>`, tone = a.kind === "watch" ? "warn watch" : "warn";
  return a.text ? `<details class="${tone}" data-key="${esc(a.key)}"><summary>${head}</summary><div>${esc([a.advice, a.text].filter(Boolean).join("\n\n"))}</div></details>` : `<div class="${tone}">${head}</div>`;
};
function showWarnings(el, d, place) {
  const mine = ranked(d.alerts?.data), open = new Set([...el.querySelectorAll("details[open]")].map((x) => x.dataset.key));
  // Skip a station's warning when the same one is already showing for this person.
  const html = mine.map((a) => banner(a, `for ${place}`)).join("") + (d.stations ?? []).map((s) => ranked(s.alerts).filter((a) => !mine.some((m) => m.key === a.key)).map((a) => banner(a, `at ${s.name}`)).join("")).join("");
  if (el.dataset.html === html) return; // don't make screen readers repeat it
  el.dataset.html = html; el.innerHTML = html;
  el.querySelectorAll("details").forEach((x) => x.open = open.has(x.dataset.key));
}
function alertSettings(el, me, email) {
  if (!me.mail_ready) { el.innerHTML = me.is_owner ? `<h2>Email warnings</h2><p>These turn on for everyone once the sending email account is added.</p>` : ""; el.hidden = !me.is_owner; return; }
  const on = me.alert_types.length > 0;
  el.innerHTML = `<h2>Email warnings</h2><p>${on ? "On" : "Off"}. Get an email at ${esc(email)} when the National Weather Service issues one of these for your place.</p>
  <form>${Object.entries(ALERTS).map(([k, l]) => `<label class="check"><input type="checkbox" value="${k}" ${(on ? me.alert_types.includes(k) : k !== "watch") ? "checked" : ""}>${l}</label>`).join("")}
  <div class="row"><button class="go">${on ? "Save" : "Turn on emails"}</button>${on ? `<button type="button" id="mailoff">Turn off</button><button type="button" id="mailtest">Send me a test</button>` : ""}</div></form><p role="status"></p><p class="soft">Emails can arrive late. Keep emergency alerts on in your phone's settings too.</p>`;
  const say = (t) => $("[role=status]", el).textContent = t;
  const save = async (types, done) => {
    try { me.alert_types = (await api("alert_settings", { types })).alert_types; alertSettings(el, me, email); $("[role=status]", el).textContent = done; } catch (e) { say(e.message); }
  };
  $("form", el).onsubmit = (e) => { e.preventDefault(); const types = [...el.querySelectorAll("input:checked")].map((x) => x.value); save(types, types.length ? "Saved. Send yourself a test to make sure it arrives." : "Emails are off."); };
  if (!on) return;
  $("#mailoff").onclick = () => save([], "Emails are off.");
  $("#mailtest").onclick = async (e) => { e.target.disabled = true; say("Sending"); try { say(`Sent to ${(await api("alert_test")).sent_to}. Check spam if you don't see it.`); } catch (err) { say(err.message); } e.target.disabled = false; };
}

// ---- My weather ----
function pickPlace(first) {
  clear();
  main.innerHTML = `<div class="band" style="max-width:560px"><h1>${first ? "Where are you?" : "Change my place"}</h1><p>Search for your town or ZIP code. Only the site stores it, rounded to about half a mile, and friends can't see it.</p>
  <form id="f"><label>Town or ZIP<input id="q" required maxlength="80" autocomplete="postal-code"></label><div class="row"><button class="go">Search</button>${first ? "" : `<a href="#home" id="back">Cancel</a>`}</div></form><p id="msg" class="bad" role="alert"></p><div id="hits" class="row"></div></div>`;
  if (!first) $("#back").onclick = (e) => { e.preventDefault(); route(); };
  $("#f").onsubmit = async (e) => {
    e.preventDefault(); $("#msg").textContent = "";
    try {
      const hits = await api("places", { q: $("#q").value });
      $("#hits").innerHTML = hits.map((h, i) => `<button type="button" data-i="${i}">${esc(h.place)}</button>`).join("");
      if (!hits.length) $("#msg").textContent = "No match. Try the nearest bigger town.";
      $("#hits").onclick = async (ev) => {
        const h = hits[ev.target.dataset.i]; if (!h) return;
        try { await api("move", h); route(); } catch (err) { $("#msg").textContent = err.message; }
      };
    } catch (err) { $("#msg").textContent = err.message; }
  };
}

async function home(live) {
  const d = await api("home");
  if (!live()) return;
  if (!d.forecast) return pickPlace(true);
  clear();
  const f = d.forecast.data, c = f?.current, s = c && sky(c.weather_code, c.is_day);
  const from = f ? Math.max(0, f.hourly.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13))) : 0;
  const lo = f && Math.min(...f.daily.temperature_2m_min), span = f && Math.max(...f.daily.temperature_2m_max) - lo || 1;
  const cams = d.webcams;
  main.innerHTML = `<div id="warn" role="alert"></div><section class="sky ${!c?.is_day ? "night" : s && s.icon !== "sun" && c.weather_code !== 2 ? "grey" : ""}"><div class="band"><div class="row" style="justify-content:space-between"><h1>${esc(d.me.place)}</h1><button id="move" type="button">Change place</button></div><div class="row jump" id="jump"></div>
  ${f ? `<div class="big">${n0(c.temperature_2m)}°</div><div class="row cond">${icon(s.icon)} ${s.label}. Feels like ${n0(c.apparent_temperature)}°</div><p>Wind ${n0(c.wind_speed_10m)} mph ${compass(c.wind_direction_10m)}, gusts ${n0(c.wind_gusts_10m)}. Humidity ${n0(c.relative_humidity_2m)}%.</p>` : ""}${fresh(d.forecast, "Open-Meteo")}</div>
  <svg class="ridge" viewBox="0 0 1200 110" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70Q90 60 170 28Q230 6 290 34Q380 78 470 52Q560 20 640 8Q720 26 800 60Q900 84 1000 40Q1080 12 1200 58V110H0z" fill="#ffffff45"/><path d="M0 92Q140 58 290 74T600 62T900 84T1200 66V110H0z" style="fill:var(--bg)"/></svg></section>
  <div class="band">${(d.alerts.data ?? []).filter((a) => !a.kind).map((a) => `<details class="alert"><summary>${esc(a.headline || a.event)}</summary><div>${esc(a.text)}\n\n${esc(a.advice)}</div></details>`).join("") || (d.alerts.fetched_at && !d.alerts.stale && !d.alerts.data?.length ? `<p>No official weather alerts for you right now.</p>` : "")}
  ${d.alerts.data ? fresh(d.alerts, "the National Weather Service") : `<p class="soft">Official alerts cover US places only, or the alert service isn't answering.</p>`}</div>
  ${f ? `<div class="band"><h2>Next 24 hours</h2><div class="hours" tabindex="0">${f.hourly.time.slice(from, from + 24).map((t, i) => { const k = from + i, day = f.daily.time.indexOf(t.slice(0, 10)), h = sky(f.hourly.weather_code[k], t >= f.daily.sunrise[day] && t < f.daily.sunset[day]); return `<div><span class="soft">${i ? hourOf(t) : "Now"}</span><b>${n0(f.hourly.temperature_2m[k])}°</b>${icon(h.icon)}<br><span class="soft">${n0(f.hourly.precipitation_probability[k])}%</span></div>`; }).join("")}</div></div>` : ""}
  <div class="band" id="radar"><h2>Live radar</h2><p class="soft">Covers the lower 48 states.</p>${RADAR}</div>
  ${f ? `<div class="band" id="days"><h2>Next 8 days</h2>${f.daily.time.map((t, i) => { const a = f.daily.temperature_2m_min[i], b = f.daily.temperature_2m_max[i], snow = f.daily.snowfall_sum[i]; return `<div class="day"><b>${i ? dayOf(t) : "Today"}</b>${icon(sky(f.daily.weather_code[i]).icon)}<span class="soft">${snow >= 0.5 ? `${snow.toFixed(1)} in snow` : `${n0(f.daily.precipitation_probability_max[i])}%`}</span><div class="range"><span>${n0(a)}°</span><div><i style="left:${(a - lo) / span * 100}%;width:${Math.max(3, (b - a) / span * 100)}%"></i></div><span>${n0(b)}°</span></div></div>`; }).join("")}</div>` : ""}
  ${cams.data?.length ? `<div class="band" id="cams"><h2>Webcams near you</h2><div class="cams">${cams.data.map((w) => `<a href="${link(w.link)}" target="_blank" rel="noopener"><img src="${link(w.image)}" alt="" loading="lazy">${esc(w.title)}</a>`).join("")}</div><p class="soft">Webcams provided by <a href="https://www.windy.com/webcams" target="_blank" rel="noopener">Windy.com</a></p></div>` : d.me.is_owner && cams.error === "not_connected" ? `<div class="band"><h2>Webcams near you</h2><p>These turn on once the free Windy key is added.</p></div>` : ""}
  <div class="band" id="mail"></div>
  <div class="band"><h2>Account</h2><p>Signed in as ${esc(d.me.name)}.</p><div class="row">${d.me.is_owner ? `<button id="inv" type="button">Invite a friend</button>` : ""}<button id="out" type="button">Sign out</button></div><div id="code" role="status"></div></div>
  <div class="band soft">Forecasts by <a href="https://open-meteo.com/">Open-Meteo.com</a> (CC BY 4.0). In an emergency, follow official warnings, not this site.</div>`;
  const warn = $("#warn"), place = d.me.place.split(",")[0];
  showWarnings(warn, d, place);
  // Keep the banner current while the page stays open.
  timers.push(setInterval(async () => { if (document.hidden) return; try { const w = await api("alerts"); if (live()) showWarnings(warn, w, place); } catch { showWarnings(warn, d, place); } }, 60000));
  const { data: signedIn } = await auth.getSession();
  if (!live()) return;
  alertSettings($("#mail"), d.me, signedIn.session?.user.email ?? "your address");
  // Buttons, not #links: the hash picks which tab is showing.
  $("#jump").innerHTML = [["radar", "Radar"], ["days", "8 days"], ["cams", "Webcams"], ["mail", "Email warnings"]].filter(([id]) => $("#" + id) && !$("#" + id).hidden).map(([id, l]) => `<button type="button" data-to="${id}">${l}</button>`).join("");
  $("#jump").onclick = (e) => $("#" + (e.target.dataset.to ?? "none"))?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  $("#move").onclick = () => pickPlace(false);
  $("#out").onclick = async () => { await auth.signOut(); signIn(false); };
  if ($("#inv")) $("#inv").onclick = invite;
  const map = makeMap($("#map"), [d.me.lat, d.me.lon], 7);
  L.circleMarker([d.me.lat, d.me.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#122036", fillOpacity: 1 }).addTo(map);
  radar(map, $("#when"), $("#play"));
}

async function invite() {
  const box = $("#code"), button = $("#inv");
  button.disabled = true;
  try {
    const { code } = await api("invite", { uses: 1 }), url = `${location.origin}${location.pathname}?invite=${code}`;
    box.innerHTML = `<p style="margin-top:14px">Send this link to one friend. It works once, for 30 days.</p><label>Invite link<input id="url" readonly></label><div class="row"><button id="copy" class="go" type="button">Copy link</button>${navigator.share ? `<button id="share" type="button">Share</button>` : ""}</div>`;
    const field = $("#url"), copy = $("#copy");
    field.value = url;
    field.onfocus = () => field.select();
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = "Copied"; setTimeout(() => copy.textContent = "Copy link", 2000); }
      catch { field.focus(); field.select(); copy.textContent = "Press and hold the link to copy"; }
    };
    // Closing the share menu without picking anything counts as an error; there is nothing to report.
    if ($("#share")) $("#share").onclick = () => navigator.share({ title: "Storm crew weather", text: "Join me on our weather site", url }).catch(() => {});
    button.textContent = "Invite another friend";
  } catch (e) { box.textContent = e.message; }
  button.disabled = false;
}

// ---- Station ----
async function station(live) {
  const all = await api("stations");
  if (!live()) return;
  clear();
  main.innerHTML = all.map((s) => {
    const o = s.now.data, warned = ranked(s.alerts).map((a) => banner(a, `at ${s.name}`)).join("");
    if (!o) return `${warned}<div class="band"><h1>${esc(s.name)}</h1><p>${s.now.error === "not_connected" ? "The station's readings start once John adds the Weather Underground key." : "Weather Underground isn't answering right now."}</p></div>`;
    const w = s.week?.data ?? [], hot = w.length && Math.max(...w.map((h) => h.high ?? -99)), cold = w.length && Math.min(...w.map((h) => h.low ?? 199));
    const facts = [["Humidity", `${n0(o.humidity)}%`], ["Dew point", `${n0(o.dew)}°`], ["Wind", `${n0(o.wind)} mph ${compass(o.wind_dir)}`], ["Gust", `${n0(o.gust)} mph`], ["Rain today", `${(o.rain_today ?? 0).toFixed(2)} in`], ["Pressure", `${o.pressure?.toFixed(2) ?? "--"} in`], ...(w.length ? [["7-day high", `${n0(hot)}°`], ["7-day low", `${n0(cold)}°`]] : [])];
    return `${warned}<section class="sky"><div class="band"><h1>${esc(s.name)}</h1><div class="big">${o.temp?.toFixed(1) ?? "--"}°</div><p class="cond">Feels like ${n0(o.feels)}°</p>${fresh(s.now, "the station", o.observed_at)}</div><svg class="ridge" viewBox="0 0 1200 110" preserveAspectRatio="none" aria-hidden="true"><path d="M0 92Q140 58 290 74T600 62T900 84T1200 66V110H0z" style="fill:var(--bg)"/></svg></section>
    <div class="band"><dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>
    ${w.length > 1 ? `<div class="band"><h2>Temperature, last 7 days</h2><svg class="plot" tabindex="0" role="img" aria-label="Hourly average temperature for the last 7 days. The table below has every value."></svg>${fresh(s.week, "Weather Underground")}<details><summary>Show as a table</summary><div class="scroll"><table><tr><th>Time</th><th>Average</th><th>Rain</th></tr>${[...w].reverse().map((h) => `<tr><td>${stamp(h.t)}</td><td>${n0(h.avg)}°</td><td>${(h.rain ?? 0).toFixed(2)} in</td></tr>`).join("")}</table></div></details></div>` : ""}`;
  }).join("");
  const plots = all.filter((s) => s.now.data && s.week?.data?.length > 1);
  document.querySelectorAll(".plot").forEach((el, i) => plot(el, plots[i].week.data.filter((h) => h.avg != null)));
}
const stamp = (t) => new Date(t).toLocaleString("en-US", { weekday: "short", hour: "numeric" });
function plot(el, rows) {
  const W = el.clientWidth, H = 240, t0 = Date.parse(rows[0].t), t1 = Date.parse(rows.at(-1).t), v = rows.map((r) => r.avg);
  const lo = Math.floor(Math.min(...v) / 10) * 10, hi = Math.ceil((Math.max(...v) + 1) / 10) * 10;
  const x = (r) => 36 + (Date.parse(r.t) - t0) / (t1 - t0) * (W - 44), y = (n) => 12 + (hi - n) / (hi - lo) * (H - 44);
  const step = hi - lo > 50 ? 20 : 10, ticks = []; for (let n = lo; n <= hi; n += step) ticks.push(n);
  const days = rows.filter((r) => new Date(r.t).getHours() === 0 && x(r) < W - 34);
  el.innerHTML = ticks.map((n) => `<line x1="36" x2="${W}" y1="${y(n)}" y2="${y(n)}" stroke="var(--line)"/><text x="0" y="${y(n) + 5}">${n}°</text>`).join("")
    + days.map((r) => `<text x="${x(r)}" y="${H - 6}">${new Date(r.t).toLocaleDateString("en-US", { weekday: "short" })}</text>`).join("")
    + `<path d="M${rows.map((r) => `${x(r).toFixed(1)} ${y(r.avg).toFixed(1)}`).join("L")}" fill="none" stroke="var(--mark)" stroke-width="2" stroke-linejoin="round"/><line id="cross" y1="12" y2="${H - 32}" stroke="var(--soft)" visibility="hidden"/>`;
  const tip = $("#tip"), cross = $("#cross", el);
  let at = rows.length - 1;
  const show = (i) => { at = Math.max(0, Math.min(rows.length - 1, i)); const r = rows[at], b = el.getBoundingClientRect(); cross.setAttribute("x1", x(r)); cross.setAttribute("x2", x(r)); cross.setAttribute("visibility", "visible"); tip.textContent = `${n0(r.avg)}° ${stamp(r.t)}`; tip.hidden = false; tip.style.left = Math.min(b.left + x(r), innerWidth - 130) + "px"; tip.style.top = b.top + "px"; };
  const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
  el.onpointermove = el.onpointerdown = (e) => { const px = e.clientX - el.getBoundingClientRect().left; show(rows.reduce((a, r, i) => Math.abs(x(r) - px) < Math.abs(x(rows[a]) - px) ? i : a, 0)); };
  el.onpointerleave = el.onblur = hide; el.onfocus = () => show(at);
  el.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } };
}

// ---- Big storms ----
const KINDS = { winter: ["Blizzards and snow", "#257de0", /Blizzard|Ice Storm|Winter|Snow/], tornado: ["Tornadoes", "#ec4647", /Tornado/], tropical: ["Tropical storms", "#6a4ce2", /Hurricane|Tropical|Surge|Typhoon/], flood: ["Flooding", "#008a17", /Flood/], wind: ["Damaging wind", "#f2a600", /Wind/] };
const kindOf = (event) => Object.keys(KINDS).find((k) => KINDS[k][2].test(event));
const seasonOf = (d) => ["winter", "spring", "summer", "fall"][Math.floor((d.getMonth() + 1) % 12 / 3)];
let pick = { kind: "", season: "" };
async function storms(live) {
  const d = await api("storms");
  if (!live()) return;
  clear();
  const now = d.now.data ?? [], date = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const active = (p) => now.some((s) => s.category === p.category && s.region === p.region) && Date.now() - Date.parse(p.last_seen) < 864e5;
  main.innerHTML = `<div class="band"><h1>${now.length ? `${now.length} major storm${now.length > 1 ? "s" : ""} on the map` : d.now.fetched_at ? "No major storms right now" : "Storm data isn't available yet"}</h1><p>Only events big enough to cover a region. Small local warnings are left out.</p>${fresh(d.now, "the National Weather Service")}
  <div class="row" id="kinds">${[["", "All types"], ...Object.entries(KINDS).map(([k, v]) => [k, v[0]])].map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join("")}<select id="season" aria-label="Season">${[["", "Any season"], ["winter", "Winter"], ["spring", "Spring"], ["summer", "Summer"], ["fall", "Fall"]].map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></div>
  ${RADAR}<p class="key soft">${Object.values(KINDS).map((v) => `<span><i style="background:${v[1]}"></i>${v[0]}</span>`).join("")}<span>T, H, W: tornado, hail and wind reports, today and yesterday</span></p></div>
  <div class="band cols"><section><h2>Happening now</h2><div id="now"></div></section><section><h2>Earlier storms</h2><p class="soft">The site started keeping history on December 28, 2026.</p><div id="past"></div></section></div>
  <div class="band cols"><section><h2>Tornado outlook today</h2><p id="spc"></p>${fresh(d.outlook, "the Storm Prediction Center")}</section><section><h2>Storm reports</h2><p id="rep"></p>${fresh(d.today, "the Storm Prediction Center")}</section><section><h2>Hurricanes and tropical storms</h2><div id="trop"></div>${fresh(d.tropics, "the National Hurricane Center")}</section></div>`;
  const map = makeMap($("#map"), [38.5, -96], innerWidth < 700 ? 3 : 4), layers = L.layerGroup().addTo(map);
  radar(map, $("#when"), $("#play"));
  const risks = (d.outlook.data?.features ?? []).map((f) => f.properties).sort((a, b) => b.DN - a.DN);
  $("#spc").textContent = !d.outlook.fetched_at ? "" : risks.length ? `Highest severe weather risk in the country: ${risks[0].LABEL2.replace(/ Risk$/, "")}.` : "No thunderstorm risk areas today.";
  const reps = [...(d.today.data ?? []), ...(d.yesterday.data ?? [])], count = (t) => reps.filter((r) => r.type === t).length;
  $("#rep").textContent = d.today.data ? `Today and yesterday: ${count("tornado")} tornado, ${count("hail")} hail and ${count("wind")} wind damage reports.` : "";
  $("#trop").innerHTML = (d.tropics.data ?? []).map((t) => `<p><b>${esc(t.name)}</b>, winds ${n0(t.wind_kt * 1.151)} mph. <a href="${link(t.link)}">Official advisory</a></p>`).join("") || (d.tropics.data ? "<p>None active in the Atlantic or eastern Pacific.</p>" : "");
  const row = (s, line) => `<div class="storm"><i style="background:${KINDS[s.category][1]}"></i><div><h3>${esc(s.title)}</h3><p style="margin:4px 0">${esc(s.states.join(", "))}</p><span class="soft">${esc(line)}</span></div></div>`;
  const draw = () => {
    const ok = (k) => !pick.kind || pick.kind === k, inSeason = (t) => !pick.season || seasonOf(new Date(t)) === pick.season, nowOk = inSeason(Date.now());
    document.querySelectorAll("#kinds button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === pick.kind));
    $("#season").value = pick.season;
    $("#now").innerHTML = now.filter((s) => nowOk && ok(s.category)).map((s) => row(s, `${s.events.join(", ")}. ${s.counties} counties${s.ends ? `, through ${new Date(s.ends).toLocaleString("en-US", { weekday: "short", hour: "numeric" })}` : ""}`)).join("") || "<p>Nothing major that matches.</p>";
    $("#past").innerHTML = d.past.filter((p) => !active(p) && ok(p.category) && inSeason(p.started_at)).map((p) => row(p, `${date(p.started_at)} to ${date(p.last_seen)}. Up to ${p.peak_counties} counties`)).join("") || "<p>Nothing saved yet that matches.</p>";
    layers.clearLayers();
    if (!nowOk) return;
    if (d.map.data) L.geoJSON(d.map.data, { filter: (f) => { const k = kindOf(f.properties.prod_type); return k && ok(k); }, style: (f) => { const c = KINDS[kindOf(f.properties.prod_type)][1]; return { color: c, weight: 1, fillColor: c, fillOpacity: 0.4 }; }, onEachFeature: (f, l) => l.bindPopup(esc(f.properties.prod_type)) }).addTo(layers);
    if (ok("tropical")) for (const t of d.tropics.data ?? []) for (const g of [t.cone, t.track]) if (g?.features) L.geoJSON(g, { style: { color: KINDS.tropical[1], weight: 3, fillOpacity: 0.2 }, onEachFeature: (_f, l) => l.bindPopup(esc(`${t.name} forecast`)) }).addTo(layers);
    if (["", "tornado", "wind"].includes(pick.kind)) for (const r of reps) if (!pick.kind || r.type === pick.kind) L.marker([r.lat, r.lon], { icon: L.divIcon({ className: "pin", iconSize: [26, 26], html: { tornado: "T", hail: "H", wind: "W" }[r.type] }), title: `${r.type} report` }).bindPopup(`<b>${esc(r.type)}: ${esc(r.place)}, ${esc(r.state)}</b><br>${esc(r.note)}`).addTo(layers);
  };
  $("#kinds").onclick = (e) => { if (e.target.dataset.k !== undefined) { pick.kind = e.target.dataset.k; draw(); } };
  $("#season").onchange = (e) => { pick.season = e.target.value; draw(); };
  draw();
}

// ---- Routing ----
const VIEWS = { home, station, storms };
let turn = 0;
async function route() {
  const mine = ++turn, name = location.hash.slice(1) in VIEWS ? location.hash.slice(1) : "home";
  const { data } = await auth.getSession();
  if (!data.session) return signIn();
  $("#nav").hidden = false;
  document.querySelectorAll("nav a").forEach((a) => a.hash === "#" + name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  clear(); main.innerHTML = `<p class="wait">Loading</p>`;
  try { await VIEWS[name](() => mine === turn); } catch (e) {
    if (mine !== turn) return;
    if (e.status === 401 || e.status === 403) { await auth.signOut(); return signIn(false, e.message); }
    console.error(e);
    main.innerHTML = `<div class="band"><h1>That didn't load</h1><p>${esc(e.status ? e.message : "Check your connection and try again.")}</p><button class="go" type="button">Try again</button></div>`;
    $("button", main).onclick = route;
  }
}
addEventListener("hashchange", route);
// Coming back to the tab after a while shows fresh numbers.
let left = 0;
document.addEventListener("visibilitychange", () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 600000 && !$("#f")) route(); });
route();

// Plan tab: the next 7 days for each Instagram page. Loaded before app.js; uses its helpers ($, api, notify, escapeHtml...).
const plan = { data: null, seen: "", open: new Set(), editing: null, adding: null, timer: null, available: false, versionAsk: null, styleAsk: null, scheduling: null, scripts: new Map(), looks: new Set() };

const PLAN_FORMAT_LABEL = { "paper-cut": "Paper-Cut", presenter: "Presenter style", "ai-video": "AI Video", reel: "Reel (your clips)", carousel: "Carousel", "photo-post": "Post" };
const PLAN_STATUS_LABEL = {
  choose_idea: "Pick an idea",
  check_script: "Check the script",
  planned: "Idea",
  preparing: "Being made",
  needs_clips: "Needs your clips",
  waiting_ai: "Waiting for AI",
  ready: "Ready to check",
  exported: "Ready to post",
  failed: "Didn't work",
  final: "Final",
  scheduled: "Final, posts by itself",
  posting: "Being posted",
  missed: "Not posted",
  check: "Check Instagram",
  posted: "Posted",
};
const RESULT_FIELDS = [["views", "Views"], ["likes", "Likes"], ["sends", "Sends"], ["saves", "Saves"], ["follows", "Follows"]];

const planStage = (it) => (["final", "scheduled", "posting", "missed", "check"].includes(it.schedule?.state) && it.status !== "posted" ? it.schedule.state : it.status === "ready" && it.exported ? "exported" : it.status);
/** Waiting for its time or going out: nothing about it may change. */
const planHeld = (it) => ["final", "scheduled", "posting", "check"].includes(planStage(it));
const jsonOpts = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

function planDayLabel(date, today) {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  const [ty, tm, td] = today.split("-").map(Number);
  const diff = Math.round((day - new Date(ty, tm - 1, td)) / 86400000);
  const name = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : day.toLocaleDateString("en-IN", { weekday: "short" });
  return { name, date: day.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) };
}

async function refreshPlan({ force = false } = {}) {
  clearTimeout(plan.timer);
  try {
    const data = await api("/api/plan");
    plan.available = true;
    const raw = JSON.stringify(data);
    const changed = raw !== plan.seen;
    plan.data = data;
    if (state.activeTab === "plan" && (force || (changed && !planIsInUse()))) {
      plan.seen = raw;
      renderPlan();
    }
  } catch (err) {
    // An older server has no planner: keep the tab hidden until the app is restarted.
    if (!plan.data) plan.available = false;
    else if (force) notify(`Could not load the plan: ${err.message}`);
  }
  $("tab-plan").classList.toggle("hidden", !plan.available);
  renderPlanBy();
  renderPlanGoal();
  if (state.activeTab === "plan" && plan.available) {
    const busy = plan.data.planning.length || plan.data.items.some((i) => i.job || i.status === "preparing" || i.schedule?.state === "posting" || i.versions?.some((v) => v.job));
    plan.timer = setTimeout(refreshPlan, busy ? 3000 : 20000);
  }
}

/** Don't redraw under the owner's hands: while typing, or while a draft is playing. */
function planIsInUse() {
  if (aiMenuIsOpen()) return true;
  const root = $("plan-sheets");
  const el = document.activeElement;
  if (el && root.contains(el) && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== "checkbox" && el.type !== "file") return true;
  return [...root.querySelectorAll("video")].some((v) => !v.paused && !v.ended);
}

function planPages() {
  return state.pages.filter((p) => !state.activePageId || p.id === state.activePageId);
}

/** The one thing to do next across the visible pages gets the circled button. */
function planNextItem(items) {
  const order = ["check", "missed", "final", "choose_idea", "check_script", "ready", "exported", "needs_clips", "failed"];
  const today = plan.data.today;
  return items
    .filter((i) => order.includes(planStage(i)) && !i.job)
    .sort((a, b) => (a.date < today) - (b.date < today) || a.date.localeCompare(b.date) || order.indexOf(planStage(a)) - order.indexOf(planStage(b)))[0]?.id;
}

function planSummary(items) {
  const count = (s) => items.filter((i) => planStage(i) === s).length;
  const parts = [
    [count("choose_idea"), "waiting for your pick"],
    [count("check_script"), count("check_script") === 1 ? "script to check" : "scripts to check"],
    [count("final") + count("scheduled"), "final"],
    [count("check") + count("missed"), "to look at"],
    [count("exported"), "ready to post"],
    [count("ready"), "to check"],
    [count("needs_clips"), "need clips"],
    [count("preparing"), "being made"],
    [count("planned") + count("waiting_ai"), "in line"],
    [count("failed"), "didn't work"],
  ].filter(([n]) => n);
  return parts.length ? parts.map(([n, t]) => `${n} ${t}`).join(" · ") : "Nothing planned yet";
}

function planButton(action, label, { primary = false, id } = {}) {
  return `<button type="button" class="btn btn-sm ${primary ? "btn-primary" : "btn-ghost"}" data-plan-act="${action}" data-id="${id}">${label}</button>`;
}

function planClipsButton(it, primary) {
  return `<label class="btn btn-sm ${primary ? "btn-primary" : "btn-ghost"}">+ Add clips<input type="file" class="visually-hidden" multiple accept="video/*,image/*" data-plan-clips="${it.id}" /></label>`;
}

function planActions(it, isNext) {
  const p = { id: it.id, primary: isNext };
  const g = { id: it.id };
  switch (planStage(it)) {
    case "choose_idea":
    case "check_script":
      return ""; // their buttons sit with the ideas and the script
    case "planned":
      if (it.steps && !it.scriptOk) return planButton("prepare", "Write the script", g) + planOldVideoButton(it);
      return it.needsFootage && !it.clipCount ? planClipsButton(it, false) : planButton("prepare", "Make it now", g) + planOldVideoButton(it);
    case "waiting_ai":
    case "failed":
      return planButton("prepare", "↻ Try again", p) + planOldVideoButton(it);
    case "needs_clips":
      return planClipsButton(it, isNext);
    case "ready":
      return planButton("schedule", "Finalize", p) + planButton("export", "Export", g) + planButton("editor", "Open in editor", g) + planRecordButton(it);
    case "exported":
      return planButton("schedule", "Finalize", p) + planButton("copy", "Copy caption", g) + planButton("folder", "Open folder", g) + planButton("posted", "✓ I posted it", g) + planRecordButton(it);
    case "final":
      return planButton("posted", "✓ I posted it", p) + planButton("copy", "Copy caption", g) + planButton("folder", "Open folder", g) + planButton("unschedule", "Change it", g);
    case "scheduled":
      return planButton("unschedule", "Change it", g);
    case "missed":
      return (it.schedule.signIn ? planButton("sign-in", "Sign in to Instagram", g) : "") + planButton("schedule", "Pick a new time", p) + planButton("posted", "✓ I posted it", g);
    case "check":
      return planButton("posted", "It's on Instagram", p) + planButton("unschedule", "It isn't there", g);
    case "posted":
      return "";
    default:
      return "";
  }
}

const planWhen = (iso) => new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** What the plan says under the version that goes out, or went out. */
function planScheduleNote(s) {
  if (!s) return "";
  if (s.state === "posted") return `<p class="plan-when">Posted on Instagram.${s.link ? ` <a href="${escapeHtml(s.link)}" target="_blank" rel="noopener noreferrer">Open it</a>` : ""}</p>`;
  if (s.state === "final") return `<p class="plan-when">Final version. ${Date.parse(s.at) < Date.now() ? `Its best time was ${planWhen(s.at)}: post it now, or press Change it for a new time` : `Post it on ${planWhen(s.at)}`}.</p>`;
  if (s.state === "scheduled") return `<p class="plan-when">This version is scheduled for ${planWhen(s.at)}. Keep the PC and this app on then.</p>`;
  if (s.state === "posting") return `<p class="plan-when">This version is being posted now.</p>`;
  return `<p class="plan-error">${s.state === "check" ? "It may or may not be on Instagram. Look at the page, then choose below." : `Not posted at ${planWhen(s.at)}.`} ${escapeHtml(s.note)}</p>`;
}

/** The day and time, filled in with the best free one. */
function planScheduleForm(it) {
  if (plan.scheduling !== it.id) return "";
  const d = new Date(it.suggestedAt), two = (n) => String(n).padStart(2, "0");
  return `<form class="plan-schedule" data-plan-schedule="${it.id}">
    <p>This locks ${it.versions?.length ? "the version used in the plan" : "this draft"} as final and makes its HD files. The time below is the best free one for this page.</p>
    <label>When to post<input type="datetime-local" name="at" required value="${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}" /></label>
    <p><label class="check"><input type="checkbox" name="auto" /> Post it for me at this time${it.aiLabel ? ", with the AI label" : ""}</label> <span class="muted">Keep the PC awake and this app open then. If not, it isn't posted.</span></p>
    <button type="submit" class="btn btn-sm btn-accent">Make it final</button>
    <button type="button" class="btn btn-sm btn-ghost" data-plan-act="schedule-cancel" data-id="${it.id}">Cancel</button>
  </form>`;
}

/** Talking posts can also be filmed by the owner. The hands-free version stays, to compare or to post on a busy day. */
const planRecordButton = (it, label = "Upload my video") => (it.format === "presenter" ? `<label class="btn btn-sm btn-ghost" title="Say every line of the script in one video. Repeat a line if you slip: the last good take is used, and the rest is cut">${label}<input type="file" class="visually-hidden" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" data-plan-recording="${it.id}" /></label>` : "");
/** A post being made again keeps its first video until the owner picks something new. */
const planOldVideoButton = (it) => (it.hasOldVideo && !["ready", "exported", "posted"].includes(planStage(it)) ? planButton("old-video", "Use the video already made", { id: it.id }) : "");

function planThumb(it) {
  const src = it.coverUrl || it.slides[0]?.url || "";
  const shape = it.format === "carousel" || it.format === "photo-post" ? "is-45" : "";
  return `<div class="plan-thumb ${shape}">${src ? `<img src="${escapeHtml(src)}" alt="" loading="lazy" />` : ""}</div>`;
}

const planSource = (b) => (b ? `<p class="muted">Based on: ${escapeHtml(b.found)} <a href="${escapeHtml(b.url)}" target="_blank" rel="noopener noreferrer">Source</a></p>` : "");

/** Step 1: the day's ideas, side by side. */
function planIdeasHtml(it, isNext) {
  const pick = (n, label, hook, cls) => `<button type="button" class="${cls}" data-plan-act="pick" data-id="${it.id}" data-option="${n}" data-hook="${escapeHtml(hook)}">${label}</button>`;
  return `<ol class="plan-ideas">${it.options.map((o, n) => `<li>
      <p class="plan-idea-hook">${escapeHtml(o.hook || o.title)}</p>
      <p>${escapeHtml(o.idea)}</p>
      ${o.why ? `<p class="muted">${escapeHtml(o.why)}</p>` : ""}
      ${planSource(o.basedOn)}
      ${it.format === "reel" && o.shots.length ? `<p class="muted">You would film: ${escapeHtml(o.shots.join("; "))}</p>` : ""}
      ${o.altHooks.length ? `<details><summary>Other opening lines</summary><ul class="plan-openings">${o.altHooks.map((h) => `<li>${escapeHtml(h)} ${pick(n, "Pick with this opening", h, "link-btn")}</li>`).join("")}</ul></details>` : ""}
      <div>${pick(n, "Pick this idea", o.hook, `btn btn-sm ${isNext && n === 0 ? "btn-primary" : "btn-ghost"}`)}</div>
    </li>`).join("")}</ol>
    <details class="plan-own" ${plan.scripts.has(`own:${it.id}`) ? "open" : ""}><summary>Use my own idea</summary>
      <label class="field"><span>Your idea for this ${escapeHtml(PLAN_FORMAT_LABEL[it.format])}</span><textarea data-plan-script="own:${it.id}" rows="3" maxlength="1500" placeholder="What's the post about?">${escapeHtml(plan.scripts.get(`own:${it.id}`) || "")}</textarea></label>
      ${planButton("own", "Write the script for this", { id: it.id })}</details>
    <div class="plan-tools">${planButton("new-ideas", "Show me other ideas", { id: it.id })}${planOldVideoButton(it)}</div>`;
}

/** Step 2: the script to edit and approve, with the look it will get. */
function planScriptHtml(it, isNext) {
  const text = plan.scripts.get(it.id) ?? it.script;
  const slides = it.format === "carousel" || it.format === "photo-post";
  const look = it.lookNow;
  const img = (id) => `<img src="/media/styles/previews/${encodeURIComponent(id)}.jpg" alt="" loading="lazy" />`;
  const others = look && plan.looks.has(it.id) ? (plan.data.looks?.[it.format] || []).filter((l) => l.id !== look.id) : [];
  return `<div class="plan-script">
    <label class="field"><span>Script</span><textarea data-plan-script="${it.id}" rows="${Math.min(28, Math.max(5, text.split("\n").length + 2))}" maxlength="8000">${escapeHtml(text)}</textarea></label>
    <p class="muted">${slides ? "One line per slide: headline | supporting line." : /^scene/im.test(text) ? "Scene lines say what we see. The name before a line says who speaks. Only the words after the name are spoken." : "One line per scene."} Change any words you like. The post uses exactly what you approve.</p>
    ${look ? `<div class="plan-look">${img(look.id)}<div><p><strong>${it.format === "paper-cut" ? "Paper-Cut look" : "Style"}: ${escapeHtml(look.label)}</strong>${look.recommended ? ` <span class="muted">Recommended</span>` : ""}</p>
      <button type="button" class="link-btn" data-plan-act="looks" data-id="${it.id}" aria-expanded="${plan.looks.has(it.id)}">${plan.looks.has(it.id) ? "Keep this one" : "Change it"}</button></div></div>` : ""}
    ${others.length ? `<ul class="plan-looks" aria-label="Other looks">${others.map((l) => `<li><button type="button" data-plan-act="look" data-id="${it.id}" data-look="${escapeHtml(l.id)}">${img(l.id)}<span>${escapeHtml(l.label)}</span></button></li>`).join("")}</ul>
      ${it.format === "paper-cut" ? `<p class="muted">Real places and Field notes share one way of telling the story, and Stop motion has its own. Changing between those, or to another look, writes the script again.</p>` : ""}` : ""}
    ${planSendHtml(it)}
    <div class="plan-tools">${planButton("approve", look ? "Approve script and look" : "Approve script", { id: it.id, primary: isNext })}
      ${planButton("rewrite", "Write it again", { id: it.id })}
      ${it.options?.length ? planButton("other-ideas", "Pick another idea", { id: it.id }) : ""}${planOldVideoButton(it)}</div>
  </div>`;
}

/** The style of a post: the owner can change it until the post is made. The planned one stays marked. */
function planStyleHtml(it) {
  const label = PLAN_FORMAT_LABEL[it.format] || it.format;
  if (!it.canRestyle || !plan.data.formats) return label;
  const best = it.plannedFormat || it.format, chosen = plan.styleAsk?.id === it.id ? plan.styleAsk.format : it.format;
  const order = [best, ...plan.data.formats.filter((f) => f !== best)];
  return `<label class="plan-style">Style <select data-plan-style="${it.id}">${order.map((f) => `<option value="${f}"${f === chosen ? " selected" : ""}>${PLAN_FORMAT_LABEL[f] || f}${f === best ? " (recommended)" : ""}</option>`).join("")}</select></label>`;
}

/** Past the idea, a new style means a new script, so it asks first. */
const planStyleAskHtml = (it) => (plan.styleAsk?.id === it.id ? `<div class="plan-script"><p>Change this to ${PLAN_FORMAT_LABEL[plan.styleAsk.format]}? The script is written again for it.${it.clipCount ? " Clips you added stay with the old version in the editor." : ""}</p>
  <div class="plan-tools">${planButton("style-yes", "Change the style", { id: it.id })}${planButton("style-no", "Keep it as it is", { id: it.id })}</div></div>` : "");

async function changePlanStyle(it, format) {
  plan.styleAsk = null;
  const { rewrite } = await api(`/api/plan/items/${it.id}/format`, jsonOpts("POST", { format }));
  plan.scripts.delete(it.id);
  plan.looks.delete(it.id);
  notify(`This one is now: ${PLAN_FORMAT_LABEL[format]}.${rewrite ? " Its script is being written again." : ""}`, "ok");
  await refreshPlan({ force: true });
}

/** What the post promises to people who comment its word. */
const planSendHtml = (it) => (it.brief?.send ? `<p><strong>Have ready to send:</strong> ${escapeHtml(it.brief.send)}</p>` : "");

/** What the planner told the builder to do, beat by beat. */
function planBriefHtml(brief) {
  const beat = (b) => `<li>${b.sec ? `<strong>${b.sec}s</strong> ` : ""}${escapeHtml(b.say || b.onScreen)}${b.say && b.onScreen ? ` <span class="muted">On screen: ${escapeHtml(b.onScreen)}</span>` : ""}</li>`;
  return `<details><summary>Edit brief</summary><ol class="plan-shots">${brief.beats.map(beat).join("")}</ol>${brief.cover ? `<p class="muted">Cover: ${escapeHtml(brief.cover)}</p>` : ""}${brief.notes ? `<p class="muted">${escapeHtml(brief.notes)}</p>` : ""}</details>`;
}

/** Who writes the plans, at the top of the page. */
function renderPlanBy() {
  const cfg = state.config;
  if (aiMenuIsOpen()) return;
  $("plan-by").innerHTML = cfg?.planner ? `${aiPickHtml({ kind: "planner", prefix: "Plans by", label: choiceLabel(cfg.planner) })}<span class="muted">Ideas, hooks and edit briefs. Posts already planned don't change.</span>` : "";
}

/** On the right of each post: what built it, or what will. */
function planBuiltBy(it) {
  if (!state.config?.builder && !it.buildWith && !it.builtBy) return "";
  const label = it.builtBy ? providerLabel(it.builtBy) : choiceLabel(it.buildWith || builderFor(it.format, it.lookNow?.id));
  return aiPickHtml({ kind: "item", id: it.id, prefix: it.builtBy ? "Built by" : "Will be built by", label, disabled: Boolean(it.job) || it.status === "posted" });
}

/** The final check: what passed, what to fix. */
function planReviewHtml(it) {
  if (it.review === undefined) return ""; // an older server
  const r = it.review;
  const again = it.job ? "" : planButton("review", r ? "Check again" : "Run the final check", { id: it.id });
  if (!r) return `<div class="plan-review"><p><strong>Final check</strong> <span class="muted">Not checked yet.</span></p>${again}</div>`;
  const bad = r.checks.filter((c) => !c.ok).length;
  return `<div class="plan-review">
    <p><strong>Final check</strong> ${bad ? `<span class="review-bad">${bad} to look at</span>` : `<span class="review-ok">All passed</span>`}${r.score ? ` <span class="muted">Pull on strangers: ${r.score} out of 10. ${escapeHtml(r.why)}</span>` : ""}</p>
    <ul>${r.checks.map((c) => `<li><span class="${c.ok ? "review-ok" : "review-bad"}">${c.ok ? "✓" : "✕"} ${escapeHtml(c.name)}</span> ${escapeHtml(c.note)}</li>`).join("")}</ul>
    ${r.fixes.length ? `<p><strong>Worth changing</strong></p><ol>${r.fixes.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ol>` : ""}
    <div class="inline-actions">${again}${it.job || !it.canFix ? "" : planButton("fix", "Make a fixed version", { id: it.id })}</div></div>`;
}

/** Mistakes the final check keeps, so the next posts avoid them. */
function planLessonsHtml(list) {
  if (!list?.length) return "";
  return `<details class="card plan-research"><summary>Mistakes we don't repeat <span class="muted">${list.length} so far, sent with every new post</span></summary>
    <ul>${list.map((l) => `<li>${escapeHtml(l.rule)}${l.times > 1 ? ` <span class="muted">Seen in ${l.times} posts</span>` : ""}</li>`).join("")}</ul></details>`;
}

/** All versions of a post side by side, to compare and choose. */
function planVersionsHtml(it) {
  const card = (v, n) => {
    const name = v.recorded ? "You, recorded" : it.format === "presenter" && v.original ? "Hands-free" : v.builtBy ? providerLabel(v.builtBy) : choiceLabel(v.buildWith || state.config.builder);
    const media = v.draftUrl || v.finalUrl
      ? `<video class="plan-video" src="${escapeHtml(v.finalUrl || v.draftUrl)}" controls playsinline preload="metadata"></video>`
      : v.slides.length ? `<div class="plan-slides">${v.slides.map((s, i) => `<img src="${escapeHtml(s.url)}" alt="Version ${n + 1}, slide ${i + 1}" loading="lazy" />`).join("")}</div>` : "";
    const using = v.id === it.projectId;
    return `<li class="plan-version${using ? " is-used" : ""}">
      <p><strong>${escapeHtml(name)}</strong>${v.original && it.format !== "presenter" ? ` <span class="muted">Original</span>` : v.fixed ? ` <span class="muted">Fixed after the check</span>` : ""}${v.review?.score ? ` <span class="muted">Scored ${v.review.score} out of 10</span>` : ""}</p>
      ${v.job ? `<div class="plan-job"><div class="progress-track" role="progressbar" aria-label="${escapeHtml(v.job.stage)}" aria-valuenow="${v.job.progress}" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:${v.job.progress}%"></div></div><span class="muted">${escapeHtml(v.job.stage)}</span></div>` : media}
      ${v.error ? `<p class="plan-error">${escapeHtml(v.error)}</p>` : ""}
      ${it.schedule?.projectId === v.id ? planScheduleNote(it.schedule) : ""}
      <div class="plan-tools">${using ? `<span class="plan-using">Used in the plan</span>` : v.done && it.status !== "posted" && !planHeld(it) ? planVersionButton("use-version", "Use this one", it.id, v.id) : ""}
      ${v.error && !v.done && !v.recorded ? planVersionButton("retry-version", "↻ Try again", it.id, v.id) : ""}
      ${v.error && !v.done && v.recorded ? planRecordButton(it, "Upload another video") : ""}
      ${v.job || v.recorded ? "" : planVersionButton("open-version", "Open in editor", it.id, v.id)}</div>
    </li>`;
  };
  return `<ul class="plan-versions" aria-label="Versions of this post">${it.versions.map(card).join("")}</ul>`;
}

const planVersionButton = (act, label, id, version) => `<button type="button" class="btn btn-sm btn-ghost" data-plan-act="${act}" data-id="${id}" data-version="${version}">${label}</button>`;

function planDetails(it) {
  const rows = [];
  if (it.versions?.length) rows.push(planVersionsHtml(it));
  else if (it.draftUrl || it.finalUrl) rows.push(`<video class="plan-video" src="${escapeHtml(it.finalUrl || it.draftUrl)}" controls playsinline preload="metadata"></video>`);
  if (it.slides.length && !it.versions?.length) rows.push(`<div class="plan-slides">${it.slides.map((s, i) => `<img src="${escapeHtml(s.url)}" alt="Slide ${i + 1}" loading="lazy" />`).join("")}</div>`);
  if (plan.editing === it.id) {
    rows.push(`<form class="plan-edit" data-plan-edit="${it.id}">
      <label class="field"><span>Hook</span><input name="hook" type="text" maxlength="200" value="${escapeHtml(it.hook)}" /></label>
      ${it.altHooks.length ? `<p class="muted plan-alt">Other hooks: ${it.altHooks.map((h) => `<button type="button" class="link-btn" data-plan-hook="${escapeHtml(h)}">${escapeHtml(h)}</button>`).join(" ")}</p>` : ""}
      <label class="field"><span>Idea</span><textarea name="idea" rows="3" maxlength="1500">${escapeHtml(it.idea)}</textarea></label>
      <div class="inline-actions"><button type="submit" class="btn btn-sm btn-accent">Save idea</button><button type="button" class="btn btn-sm btn-ghost" data-plan-act="edit-cancel" data-id="${it.id}">Cancel</button></div>
    </form>`);
  } else if (it.idea) rows.push(`<p>${escapeHtml(it.idea)}</p>`);
  if (it.why) rows.push(`<p class="muted"><strong>Why it could spread:</strong> ${escapeHtml(it.why)}</p>`);
  if (it.basedOn) rows.push(planSource(it.basedOn));
  if (it.format === "reel" && it.shots.length) rows.push(`<div><strong>Film these</strong><ul class="plan-shots">${it.shots.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul></div>`);
  if (planStage(it) !== "check_script") rows.push(planSendHtml(it));
  if (it.brief) rows.push(planBriefHtml(it.brief));
  if (it.script && planStage(it) !== "check_script") rows.push(`<details><summary>Script</summary><pre class="plan-text">${escapeHtml(it.script)}</pre></details>`);
  if (it.builtBy) rows.push(planReviewHtml(it));
  if (it.caption.trim()) rows.push(`<details><summary>Post caption</summary><pre class="plan-text">${escapeHtml(it.caption.trim())}</pre></details>`);
  const canEdit = !it.projectId && it.status === "planned" && plan.editing !== it.id;
  rows.push(`<div class="plan-tools">
    ${planHeld(it) ? "" : `<label class="plan-move">Move to <input type="date" value="${it.date}" data-plan-date="${it.id}" /></label>`}
    ${canEdit ? planButton("edit", "Change idea", { id: it.id }) : ""}
    ${it.projectId && planStage(it) !== "ready" ? planButton("editor", "Open in editor", { id: it.id }) : ""}
    ${planStage(it) === "exported" ? planButton("export", "Export again", { id: it.id }) : ""}
    ${it.status === "posted" ? planButton("unpost", "Not posted yet", { id: it.id }) : ""}
    ${planHeld(it) ? "" : `<button type="button" class="btn btn-sm btn-ghost btn-danger-quiet" data-plan-act="remove" data-id="${it.id}">Remove from plan</button>`}
  </div>`);
  return `<div class="plan-details">${rows.join("")}</div>`;
}

function planResults(it) {
  return `<form class="plan-results" data-plan-results="${it.id}">
    ${RESULT_FIELDS.map(([k, label]) => `<label><span>${label}</span><input name="${k}" type="text" inputmode="numeric" pattern="[0-9]*" value="${it.results?.[k] ?? ""}" /></label>`).join("")}
    <button type="submit" class="btn btn-sm btn-ghost">Save results</button>
  </form>`;
}

function planItemHtml(it, nextId) {
  const stage = planStage(it);
  const open = plan.open.has(it.id);
  const err = it.exportError || (["failed", "waiting_ai"].includes(stage) ? it.error : "");
  return `<article class="plan-item is-${stage}" data-item="${it.id}">
    ${planThumb(it)}
    <div class="plan-main">
      <div class="plan-top"><p class="plan-meta">${planStyleHtml(it)} · <span class="plan-status">${PLAN_STATUS_LABEL[stage] || stage}</span>${it.test ? ` · Length test, ${escapeHtml(it.test)}` : ""}</p>${planBuiltBy(it)}</div>
      <h4>${stage === "choose_idea" ? "Which idea do you want for this day?" : escapeHtml(it.hook || it.title)}</h4>
      ${it.job ? `<div class="plan-job"><div class="progress-track" role="progressbar" aria-label="${escapeHtml(it.job.stage)}" aria-valuenow="${it.job.progress}" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:${it.job.progress}%"></div></div><span class="muted">${escapeHtml(it.job.stage)}</span></div>` : ""}
      ${plan.versionAsk?.id === it.id ? versionAskHtml(plan.versionAsk.choice, `data-id="${it.id}" data-plan-version`) : ""}
      ${planStyleAskHtml(it)}
      ${err ? `<p class="plan-error">${escapeHtml(err)}</p>` : ""}
      ${planScheduleNote(it.schedule)}${planScheduleForm(it)}
      ${it.aiLabel && ["exported", "final"].includes(stage) ? `<p class="plan-label-note">When you post: turn on Instagram's AI label. This one uses an AI voice, and unlabelled ones can lose reach.</p>` : ""}
      ${stage === "posted" ? planResults(it) : ""}
      ${it.job ? "" : stage === "choose_idea" ? planIdeasHtml(it, it.id === nextId) : stage === "check_script" ? planScriptHtml(it, it.id === nextId) : ""}
      <div class="plan-actions">${it.job ? "" : planActions(it, it.id === nextId)}
        <button type="button" class="link-btn" data-plan-act="toggle" data-id="${it.id}" aria-expanded="${open}">${open ? "Hide details" : it.versions?.length ? `Compare ${it.versions.length} versions` : it.draftUrl || it.slides.length ? "Watch and details" : "Details"}</button></div>
      ${open ? planDetails(it) : ""}
    </div>
  </article>`;
}

function planAddForm(page, date) {
  return `<form class="plan-add-form" data-plan-add="${page.id}" data-date="${date}">
    <label class="field"><span>Your idea</span><textarea name="idea" rows="2" maxlength="1500" required placeholder="What's the post about?"></textarea></label>
    <div class="inline-actions"><select name="format" aria-label="Format">${Object.entries(PLAN_FORMAT_LABEL).map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
    <button type="submit" class="btn btn-sm btn-accent">Add to plan</button><button type="button" class="btn btn-sm btn-ghost" data-plan-act="add-cancel">Cancel</button></div>
  </form>`;
}

function planSheetHtml(page, nextId) {
  const { items, days, today, planning } = plan.data;
  const mine = items.filter((i) => i.pageId === page.id);
  const live = mine.filter((i) => i.status !== "posted");
  const late = live.filter((i) => i.date < today);
  const later = live.filter((i) => i.date > days[days.length - 1]);
  const posted = mine.filter((i) => i.status === "posted").sort((a, b) => b.date.localeCompare(a.date));
  const busy = planning.includes(page.id);
  const row = (date, list, cls = "") => {
    const l = planDayLabel(date, today);
    const key = `${page.id}|${date}`;
    const body = list.map((i) => planItemHtml(i, nextId)).join("") || (plan.adding === key ? "" : `<p class="plan-free"><button type="button" class="link-btn" data-plan-act="add" data-key="${key}">+ Add an idea</button></p>`);
    return `<li class="plan-day ${cls}"><div class="plan-date"><strong>${l.name}</strong><span>${l.date}</span></div><div class="plan-cell">${body}${plan.adding === key ? planAddForm(page, date) : ""}</div></li>`;
  };
  const group = (list, cls) => [...new Set(list.map((i) => i.date))].map((d) => row(d, list.filter((i) => i.date === d), cls)).join("");
  return `<section class="card plan-sheet" aria-labelledby="plan-h-${page.id}">
    <div class="plan-head">
      <div><h2 id="plan-h-${page.id}"><span class="page-swatch" style="background:${escapeHtml(page.accent || "transparent")}" aria-hidden="true"></span>${escapeHtml(page.name)}</h2>
      <p class="muted">${planSummary(live)}</p></div>
      <div class="plan-head-actions">
        <label class="check" title="Finds ideas for the next 7 days while the app is open. Nothing is made until you approve its idea, script and look"><input type="checkbox" data-plan-auto="${page.id}" ${page.autopilot ? "checked" : ""} /> Find ideas for me</label>
        <button type="button" class="btn btn-sm btn-ghost" data-plan-act="generate" data-page="${page.id}" ${busy ? "disabled" : ""}>${busy ? "Planning…" : "✨ Ideas for empty days"}</button>
        <button type="button" class="link-btn" data-plan-act="strategy" data-page="${page.id}">Edit strategy</button>
      </div>
    </div>
    ${late.length ? `<h3 class="plan-sub">Missed its day</h3><ol class="plan-days">${group(late, "is-late")}</ol>` : ""}
    ${planStrategyHtml(plan.data.results?.[page.id])}
    ${planTopicsHtml(plan.data.topics?.[page.id])}
    <ol class="plan-days">${days.map((d) => row(d, mine.filter((i) => i.date === d))).join("")}</ol>
    ${later.length ? `<h3 class="plan-sub">Later</h3><ol class="plan-days">${group(later)}</ol>` : ""}
    ${posted.some((i) => i.date < today) ? `<details class="plan-history"><summary>Posted before (${posted.filter((i) => i.date < today).length})</summary><ol class="plan-days">${group(posted.filter((i) => i.date < today))}</ol></details>` : ""}
  </section>`;
}

/** What this page's own numbers showed, and what the plan changes because of it. */
function planStrategyHtml(r) {
  if (!r) return "";
  const list = (l) => `<ul>${l.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
  const failed = r.error ? `<p class="plan-error">${escapeHtml(r.error)}${r.at ? " The plan uses the last numbers." : ""}</p>` : "";
  return `${failed}${r.strategy ? `<details class="plan-topics" open><summary>What changes this week <span class="muted">From ${(r.posts || []).length} posts, ${escapeHtml(String(r.strategy.at).slice(0, 10))}</span></summary>${r.strategy.learned.length ? `<p class="muted">${escapeHtml(r.strategy.learned.join(" "))}</p>` : ""}${list(r.strategy.changes)}</details>` : ""}`;
}

/** The owner's goal, and where each page stands. */
function renderPlanGoal() {
  const g = plan.data?.goal;
  if (!g) return;
  const past = plan.data.today > g.by, target = past ? g.final : g.first;
  const pages = planPages().map((p) => { const r = plan.data.results?.[p.id]; return `${escapeHtml(p.name)}: ${r?.at ? `${r.followers.toLocaleString("en-IN")} followers` : "not counted yet"}`; });
  $("plan-goal").innerHTML = `<strong>Goal: ${target.toLocaleString("en-US")} followers ${past ? "as soon as possible" : `by ${new Date(`${g.by}T12:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}</strong><span class="muted">${pages.join(" · ")}</span><button type="button" class="btn btn-sm btn-ghost" data-plan-act="sign-in">Sign in to Instagram</button>`;
}

/** What this page's niche is talking about, found while planning. */
function planTopicsHtml(t) {
  if (!t?.topics?.length) return "";
  return `<details class="plan-topics"><summary>Popular in this niche <span class="muted">Checked ${escapeHtml(String(t.at).slice(0, 10))}</span></summary>
    <ul>${t.topics.map((x) => `<li><strong>${escapeHtml(x.topic)}</strong> <span class="muted">${escapeHtml(x.why)}</span> <a href="${escapeHtml(x.url)}" target="_blank" rel="noopener noreferrer">Source</a></li>`).join("")}</ul></details>`;
}

/** What Claude's weekly web research found, with links. Shown under the plan. */
function planResearchHtml(r) {
  if (!r?.findings?.length) return "";
  return `<details class="card plan-research"><summary>What the web says works now <span class="muted">Checked ${escapeHtml(String(r.at).slice(0, 10))}, refreshed weekly before planning</span></summary>
    <ul>${r.findings.map((f) => `<li>${escapeHtml(f.advice)} <span class="muted">${escapeHtml(f.evidence)}</span> <a href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.source || "Source")}</a></li>`).join("")}</ul></details>`;
}

function renderPlan() {
  const root = $("plan-sheets");
  const focus = document.activeElement?.closest?.("[data-plan-act]");
  const again = focus && root.contains(focus) ? { act: focus.dataset.planAct, id: focus.dataset.id } : null;
  const historyOpen = [...root.querySelectorAll(".plan-history")].some((d) => d.open);
  const pages = planPages();
  const notes = $("plan-research");
  const notesOpen = [...notes.children].map((d) => d.open);
  notes.innerHTML = planLessonsHtml(plan.data.lessons) + planResearchHtml(plan.data.research);
  if (notesOpen.length === notes.children.length) [...notes.children].forEach((d, i) => (d.open = notesOpen[i]));
  if (!pages.length) {
    root.innerHTML = `<section class="card create-empty plan-none"><h2>Add your first page</h2><p class="muted">The planner works per Instagram page.</p></section>`;
    return;
  }
  const visible = plan.data.items.filter((i) => pages.some((p) => p.id === i.pageId));
  const nextId = planNextItem(visible);
  root.innerHTML = pages.map((p) => planSheetHtml(p, nextId)).join("");
  root.classList.toggle("is-single", pages.length === 1);
  if (historyOpen) root.querySelectorAll(".plan-history").forEach((d) => (d.open = true));
  decorateIcons(root);
  if (again) root.querySelector(`[data-plan-act="${again.act}"]${again.id ? `[data-id="${again.id}"]` : ""}`)?.focus();
}

async function planPut(id, body, okMessage) {
  await api(`/api/plan/items/${id}`, jsonOpts("PUT", body));
  if (okMessage) notify(okMessage, "ok");
  await refreshPlan({ force: true });
}

async function openPlanItemInEditor(it) {
  if (!pageById(state.activePageId) || state.activePageId !== it.pageId) {
    setActivePage("");
    renderPageOptions();
  }
  const { projects } = await api("/api/projects");
  state.projects = projects;
  const { format } = it;
  state.activeProjectByFormat[format] = it.projectId;
  await setTab(format === "photo-post" ? "post" : format);
}

async function pickPlanner(choice) {
  try {
    await api("/api/config", jsonOpts("POST", { plannerAi: choice.ai, plannerModel: choice.model }));
    await refreshHealthAndConfig();
    notify(`${choiceLabel(choice)} writes the plans now.`, "ok");
  } catch (err) {
    notify(err.message);
  }
}

async function pickBuilder(it, choice) {
  if (it.builtBy) {
    plan.versionAsk = { id: it.id, choice };
    renderPlan();
    $("plan-sheets").querySelector("[data-plan-version=yes]")?.focus();
    return;
  }
  try {
    await planPut(it.id, { buildWith: choice }, `${choiceLabel(choice)} will build this one.`);
  } catch (err) {
    notify(err.message);
  }
}

async function onPlanClick(e) {
  const pick = e.target.closest("[data-ai-pick]");
  if (pick) {
    const post = plan.data.items.find((i) => i.id === pick.dataset.id);
    openAiMenu(pick, choiceOf(post.builtBy) || post.buildWith || builderFor(post.format, post.lookNow?.id), (choice) => pickBuilder(post, choice));
    return;
  }
  const answer = e.target.closest("[data-plan-version]");
  if (answer) {
    const { id, choice } = plan.versionAsk;
    plan.versionAsk = null;
    if (answer.dataset.planVersion === "yes") {
      answer.disabled = true;
      try {
        await api(`/api/projects/${plan.data.items.find((i) => i.id === id).projectId}/version`, jsonOpts("POST", choice));
        plan.open.add(id);
      } catch (err) {
        notify(err.message);
      }
      return refreshPlan({ force: true });
    }
    return renderPlan();
  }
  const hook = e.target.closest("[data-plan-hook]");
  if (hook) {
    hook.closest("form").elements.hook.value = hook.dataset.planHook;
    return;
  }
  const btn = e.target.closest("[data-plan-act]");
  if (!btn) return;
  const act = btn.dataset.planAct;
  const it = plan.data.items.find((i) => i.id === btn.dataset.id);
  try {
    if (act === "style-yes") {
      btn.disabled = true;
      return await changePlanStyle(it, plan.styleAsk.format);
    }
    if (act === "style-no") plan.styleAsk = null;
    else if (act === "looks") plan.looks.has(it.id) ? plan.looks.delete(it.id) : plan.looks.add(it.id);
    else if (["pick", "own", "new-ideas", "other-ideas", "rewrite", "look", "approve"].includes(act)) {
      const own = (plan.scripts.get(`own:${it.id}`) || "").trim();
      if (act === "own" && !own) return notify("Write your idea first.");
      // Typed changes would be lost, so these ask twice when the script was edited.
      const edited = plan.scripts.has(it.id) && plan.scripts.get(it.id) !== it.script;
      if (edited && ["rewrite", "other-ideas", "look"].includes(act) && !confirmClick(btn, "Lose your changes?")) return;
      const body = { own: { own }, pick: { option: Number(btn.dataset.option), hook: btn.dataset.hook }, look: { look: btn.dataset.look }, approve: { script: plan.scripts.get(it.id) ?? it.script } }[act];
      btn.disabled = true;
      await api(`/api/plan/items/${it.id}/${act === "own" ? "pick" : act}`, jsonOpts("POST", body));
      plan.scripts.delete(it.id);
      if (act === "pick" || act === "own") plan.scripts.delete(`own:${it.id}`);
      plan.looks.delete(it.id);
      if (act === "pick" || act === "own") notify("Writing the script. You'll check it here before anything is made.", "ok");
      if (act === "approve") notify(it.needsFootage ? "Approved. Add your clips next." : "Approved. The post is being made now.", "ok");
      return await refreshPlan({ force: true });
    } else if (act === "toggle") plan.open.has(it.id) ? plan.open.delete(it.id) : plan.open.add(it.id);
    else if (act === "edit") plan.editing = it.id;
    else if (act === "edit-cancel") plan.editing = null;
    else if (act === "add") plan.adding = btn.dataset.key;
    else if (act === "add-cancel") plan.adding = null;
    else if (act === "strategy") {
      openPagesModal();
      editPage(btn.dataset.page);
      return;
    } else if (act === "editor") return await openPlanItemInEditor(it);
    else if (act === "open-version") return await openPlanItemInEditor({ ...it, projectId: btn.dataset.version });
    else if (act === "old-video") {
      if (!confirmClick(btn, "Stop the new one?")) return;
      await api(`/api/plan/items/${it.id}/old-video`, jsonOpts("POST"));
      notify("Back to the video already made.", "ok");
      return await refreshPlan({ force: true });
    }
    else if (act === "review") {
      await api(`/api/projects/${it.projectId}/review`, jsonOpts("POST"));
      notify("Checking the post. The result shows here in about a minute.", "ok");
      return await refreshPlan({ force: true });
    }
    else if (act === "fix") {
      await api(`/api/projects/${it.projectId}/fix`, jsonOpts("POST"));
      notify("Making a fixed version. The first one stays, and both show here to compare.", "ok");
      return await refreshPlan({ force: true });
    }
    else if (act === "use-version") return await planPut(it.id, { useVersion: btn.dataset.version }, "The plan uses this version now. The other one is kept.");
    else if (act === "retry-version") {
      await api(`/api/projects/${btn.dataset.version}/build`, jsonOpts("POST"));
      return await refreshPlan({ force: true });
    }
    else if (act === "remove") {
      if (!confirmClick(btn, "Remove?")) return;
      await api(`/api/plan/items/${it.id}`, { method: "DELETE" });
      notify("Removed from the plan. Anything already made for it stays in the editor.", "ok");
      return await refreshPlan({ force: true });
    } else if (act === "copy") {
      await navigator.clipboard.writeText(it.caption.trim());
      return notify("Caption copied.", "ok");
    } else if (act === "folder") return void (await api(`/api/plan/items/${it.id}/open-folder`, jsonOpts("POST")));
    else if (act === "posted") return await planPut(it.id, { posted: true }, "Marked as posted. Add its results after a day or two: the next plan learns from them.");
    else if (act === "schedule") plan.scheduling = it.id;
    else if (act === "schedule-cancel") plan.scheduling = null;
    else if (act === "unschedule") {
      await api(`/api/plan/items/${it.id}/unschedule`, jsonOpts("POST"));
      notify("It isn't final any more. You can change it again.", "ok");
      return await refreshPlan({ force: true });
    }
    else if (act === "sign-in") {
      await api("/api/plan/instagram-sign-in", jsonOpts("POST"));
      return notify("A Chrome window is opening. Sign in to each page there, then close that window.", "ok");
    }
    else if (act === "unpost") return await planPut(it.id, { posted: false });
    else {
      btn.disabled = true;
      if (act === "generate") await api("/api/plan/generate", jsonOpts("POST", { pageId: btn.dataset.page }));
      if (act === "prepare" || act === "export") await api(`/api/plan/items/${it.id}/${act}`, jsonOpts("POST"));
      return await refreshPlan({ force: true });
    }
    renderPlan();
    if (act === "schedule") $("plan-sheets").querySelector(".plan-schedule input")?.focus();
    if (act === "add") $("plan-sheets").querySelector(".plan-add-form textarea")?.focus();
    if (act === "edit") $("plan-sheets").querySelector(".plan-edit input")?.focus();
  } catch (err) {
    btn.disabled = false;
    notify(err.message);
  }
}

async function onPlanSubmit(e) {
  const form = e.target;
  e.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  try {
    if (form.dataset.planEdit) {
      await api(`/api/plan/items/${form.dataset.planEdit}`, jsonOpts("PUT", fields));
      plan.editing = null;
    } else if (form.dataset.planResults) {
      await api(`/api/plan/items/${form.dataset.planResults}`, jsonOpts("PUT", { results: fields }));
      notify("Results saved.", "ok");
    } else if (form.dataset.planSchedule) {
      const when = new Date(fields.at);
      await api(`/api/plan/items/${form.dataset.planSchedule}/schedule`, jsonOpts("POST", { at: when.toISOString(), auto: fields.auto === "on" }));
      plan.scheduling = null;
      notify(`Final. ${fields.auto === "on" ? "It is posted" : "Post it"} on ${planWhen(when)}. Its HD files are being made now.`, "ok");
    } else if (form.dataset.planAdd) {
      await api("/api/plan/items", jsonOpts("POST", { ...fields, pageId: form.dataset.planAdd, date: form.dataset.date }));
      plan.adding = null;
    }
    await refreshPlan({ force: true });
  } catch (err) {
    notify(err.message);
  }
}

async function onPlanChange(e) {
  const el = e.target;
  try {
    if (el.dataset.planAuto) {
      const { page } = await api(`/api/pages/${el.dataset.planAuto}`, jsonOpts("PUT", { autopilot: el.checked }));
      state.pages = state.pages.map((p) => (p.id === page.id ? page : p));
      notify(el.checked ? `${page.name}: ideas appear here while the app is open. You approve each one before it's made.` : `${page.name}: nothing is made until you ask.`, "ok");
    } else if (el.dataset.planStyle) {
      const it = plan.data.items.find((i) => i.id === el.dataset.planStyle);
      plan.styleAsk = null;
      if (el.value !== it.format) {
        if (it.status === "choose_idea") return await changePlanStyle(it, el.value);
        plan.styleAsk = { id: it.id, format: el.value };
      }
      renderPlan();
      $("plan-sheets").querySelector(`[data-plan-act="style-yes"][data-id="${it.id}"]`)?.focus();
    } else if (el.dataset.planDate && el.value) {
      await planPut(el.dataset.planDate, { date: el.value }, "Moved.");
    } else if (el.dataset.planRecording && el.files.length) {
      const [file] = el.files;
      el.closest("label").classList.add("is-busy");
      notify("Adding your video...", "info");
      await api(`/api/plan/items/${el.dataset.planRecording}/recording?filename=${encodeURIComponent(file.name)}`, { method: "PUT", body: file });
      plan.open.add(el.dataset.planRecording);
      notify("Got it. Your version is being made and will show next to the hands-free one.", "ok");
      await refreshPlan({ force: true });
    } else if (el.dataset.planClips && el.files.length) {
      const id = el.dataset.planClips;
      const files = [...el.files];
      const label = el.closest("label");
      label.classList.add("is-busy");
      notify(`Adding ${files.length} file${files.length === 1 ? "" : "s"}…`, "info");
      const { projectId } = await api(`/api/plan/items/${id}/project`, jsonOpts("POST"));
      for (const f of files) await api(`/api/projects/${projectId}/upload?filename=${encodeURIComponent(f.name)}&role=auto`, { method: "PUT", body: f });
      await api(`/api/plan/items/${id}/prepare`, jsonOpts("POST"));
      await refreshPlan({ force: true });
    }
  } catch (err) {
    notify(err.message);
    await refreshPlan({ force: true });
  }
}

function wirePlanEvents() {
  $("tab-plan").addEventListener("click", () => setTab("plan"));
  $("plan-sheets").addEventListener("click", onPlanClick);
  $("plan-goal").addEventListener("click", onPlanClick);
  $("plan-by").addEventListener("click", (e) => {
    const pick = e.target.closest("[data-ai-pick]");
    if (pick) openAiMenu(pick, state.config.planner, pickPlanner);
  });
  $("plan-sheets").addEventListener("submit", onPlanSubmit);
  $("plan-sheets").addEventListener("change", onPlanChange);
  // Kept outside the page, so a redraw never loses what was typed.
  $("plan-sheets").addEventListener("input", (e) => {
    if (e.target.dataset.planScript) plan.scripts.set(e.target.dataset.planScript, e.target.value);
  });
}

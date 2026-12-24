// "Plans by" and "Built by": which AI and model, with a menu to change it. Loaded before plan.js and app.js.
const aiMenu = { models: null, anchor: null, onPick: null, tab: "", current: null };

const AI_NAME = { gemini: "Gemini", claude: "Claude" };

/** "claude:claude-sonnet-5-6" → "Claude Sonnet 5.6" */
function providerLabel(provider) {
  const [kind, id = ""] = String(provider || "").split(":");
  if (kind === "ollama") return "Offline AI";
  if (kind !== "gemini" && kind !== "claude") return provider ? "Basic built-in writer" : "";
  if (id === "gemini-antigravity") return "Gemini in Antigravity";
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?$/.exec(id);
  if (claude) return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ""}`;
  const words = id.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return kind === "claude" ? `Claude ${words}`.trim() : words || "Gemini";
}

/** Same for a pick that hasn't been used yet: { ai, model }. "auto" shows the model it stands for. */
function choiceLabel(choice) {
  if (!choice) return "Offline AI";
  const row = aiMenu.models?.[choice.ai]?.models.find((m) => m.id === choice.model);
  if (row) return row.label;
  return choice.model === "auto" ? "Gemini" : providerLabel(`${choice.ai}:${choice.model}`);
}

/** The menu entry for what built a post: "claude:claude-opus-5-6" → { ai: "claude", model: "opus" } */
function choiceOf(provider) {
  const [ai, id = ""] = String(provider || "").split(":");
  if (ai === "claude") return { ai, model: ["opus", "haiku"].find((m) => id.includes(m)) || "sonnet" };
  if (ai !== "gemini") return null;
  const recommended = aiMenu.models?.gemini.models.find((m) => m.recommended);
  return { ai, model: recommended && recommended.label === providerLabel(provider) ? "auto" : id };
}

async function loadAiModels() {
  try {
    aiMenu.models = await api("/api/ai-models");
  } catch {
    aiMenu.models = null; // an older server: the pickers stay hidden
  }
  return aiMenu.models;
}

function aiPickHtml({ kind, id = "", prefix, label, disabled = false }) {
  if (!aiMenu.models) return "";
  return `<button type="button" class="ai-pick" data-ai-pick="${kind}" data-id="${escapeHtml(id)}" aria-haspopup="dialog" ${disabled ? "disabled" : ""}><span>${prefix}</span> <strong>${escapeHtml(label)}</strong><span class="ai-caret" aria-hidden="true"></span></button>`;
}

/** Asks before a finished post gets another version: it takes a while and may use the Claude plan. */
function versionAskHtml(choice, act) {
  return `<div class="version-ask" role="group" aria-label="Make another version">
    <p>Make another version with <strong>${escapeHtml(choiceLabel(choice))}</strong>? This one stays as it is, so you can compare.${choice.ai === "claude" ? " It uses some of your Claude plan." : ""}</p>
    <div class="inline-actions"><button type="button" class="btn btn-sm btn-accent" ${act}="yes">Make it</button><button type="button" class="btn btn-sm btn-ghost" ${act}="no">Cancel</button></div>
  </div>`;
}

function renderAiMenu() {
  const { models, tab, current } = aiMenu;
  const side = models[tab];
  const picked = (m) => current?.ai === tab && (current.model === m.id || (!current.model && m.recommended));
  $("ai-menu").innerHTML = `<div class="ai-menu-side" role="group" aria-label="AI">${["gemini", "claude"].map((ai) => `<button type="button" data-ai-tab="${ai}" aria-pressed="${ai === tab}">${AI_NAME[ai]}</button>`).join("")}</div>
    <div class="ai-menu-models" role="group" aria-label="${AI_NAME[tab]} models">${side.error ? `<p class="muted">${escapeHtml(side.error)}</p>` : side.models.map((m) => `<button type="button" data-ai-model="${escapeHtml(m.id)}" aria-pressed="${Boolean(picked(m))}"><span class="ai-model-name">${escapeHtml(m.label)}${m.recommended ? ` <em>Recommended</em>` : ""}</span>${m.note ? `<small>${escapeHtml(m.note)}</small>` : ""}</button>`).join("")}</div>`;
}

function placeAiMenu() {
  const menu = $("ai-menu");
  const a = aiMenu.anchor.getBoundingClientRect();
  const w = menu.offsetWidth;
  const h = menu.offsetHeight;
  const below = a.bottom + 6 + h <= window.innerHeight || a.top < h + 12;
  menu.style.left = `${Math.max(8, Math.min(a.right - w, window.innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, below ? Math.min(a.bottom + 6, window.innerHeight - h - 8) : a.top - h - 6)}px`;
}

function openAiMenu(anchor, current, onPick) {
  if (!$("ai-menu").classList.contains("hidden") && aiMenu.anchor === anchor) return closeAiMenu();
  Object.assign(aiMenu, { anchor, current, onPick, tab: current?.ai || "gemini" });
  $("ai-menu").classList.remove("hidden");
  renderAiMenu();
  placeAiMenu();
  $("ai-menu").querySelector("[aria-pressed=true]")?.focus();
}

function closeAiMenu({ refocus = false } = {}) {
  const wasOpen = !$("ai-menu").classList.contains("hidden");
  $("ai-menu").classList.add("hidden");
  if (wasOpen && refocus && aiMenu.anchor?.isConnected) aiMenu.anchor.focus();
}

const aiMenuIsOpen = () => !$("ai-menu").classList.contains("hidden");

function wireAiPicker() {
  const menu = $("ai-menu");
  const showTab = (btn, focus) => {
    if (!btn || btn.dataset.aiTab === aiMenu.tab) return;
    aiMenu.tab = btn.dataset.aiTab;
    renderAiMenu();
    placeAiMenu();
    if (focus) menu.querySelector(`[data-ai-tab="${aiMenu.tab}"]`).focus();
  };
  menu.addEventListener("mouseover", (e) => showTab(e.target.closest("[data-ai-tab]"), false));
  menu.addEventListener("click", (e) => {
    e.stopPropagation();
    showTab(e.target.closest("[data-ai-tab]"), true);
    const model = e.target.closest("[data-ai-model]");
    if (!model) return;
    const { onPick, tab } = aiMenu;
    closeAiMenu({ refocus: true });
    onPick({ ai: tab, model: model.dataset.aiModel });
  });
  document.addEventListener("click", (e) => {
    if (aiMenuIsOpen() && !aiMenu.anchor.contains(e.target)) closeAiMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (!aiMenuIsOpen()) return;
    if (e.key === "Escape") return closeAiMenu({ refocus: true });
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key) || !menu.contains(document.activeElement)) return;
    e.preventDefault();
    const inModels = Boolean(document.activeElement.closest(".ai-menu-models"));
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const side = e.key === "ArrowRight" ? ".ai-menu-models" : ".ai-menu-side";
      (menu.querySelector(`${side} [aria-pressed=true]`) || menu.querySelector(`${side} button`))?.focus();
      return;
    }
    const list = [...menu.querySelectorAll(inModels ? "[data-ai-model]" : "[data-ai-tab]")];
    const next = list[(list.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length];
    if (inModels) next.focus();
    else showTab(next, true);
  });
  window.addEventListener("resize", () => closeAiMenu());
  window.addEventListener("scroll", (e) => { if (aiMenuIsOpen() && !menu.contains(e.target)) closeAiMenu(); }, true);
}

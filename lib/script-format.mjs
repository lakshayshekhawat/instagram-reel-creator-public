// A paper-cut script as the owner reads it: what we see, who speaks, and the words.
//   Scene 4: Alex climbs into a time machine and takes off.
//   Narrator: So, naturally... he shops for a time machine.
// Only the words after a name are ever spoken or shown. Older scripts, with bare lines, still work.
const SCENE = /^\s*scene(?:\s*\d+)?\s*[:.–—-]\s*/i;
const WHO = /^\s*(alex|me|user|you|claude|announcement|narrator|system|voice)\s*:\s*/i;

/** alex | claude | narrator, or "" when the text names nobody known. */
export function speakerOf(name) {
  const n = String(name || "").trim().toLowerCase();
  return /^(me|user|you|alex)$/.test(n) ? "alex" : n === "claude" ? "claude" : /^(narrator|announcement|system|voice)$/.test(n) ? "narrator" : "";
}

/** One entry per spoken line: { speaker ("" when unlabelled), say, scene }. */
export function parseScript(text) {
  const out = [];
  let scene = "";
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (SCENE.test(line)) { scene = line.replace(SCENE, "").trim(); continue; }
    const who = WHO.exec(line), say = who ? line.slice(who[0].length).trim() : line;
    if (say) { out.push({ speaker: who ? speakerOf(who[1]) : "", say, scene }); scene = ""; }
  }
  return out;
}

export const isLabelled = (text) => parseScript(text).some((l) => l.speaker);
/** Only what is said, one line per scene. */
export const spokenText = (text) => parseScript(text).map((l) => l.say).join("\n");

const NAMES = { alex: "Alex", claude: "Claude", narrator: "Narrator" };
/** A reel where only Alex talks and nothing is described stays a plain list of lines. */
export function formatScript(lines) {
  const list = lines.filter((l) => l.say);
  const plain = list.every((l) => !l.scene && (!l.speaker || l.speaker === "alex"));
  return plain
    ? list.map((l) => l.say).join("\n")
    : list.map((l, i) => `${l.scene ? `Scene ${i + 1}: ${l.scene}\n` : ""}${NAMES[l.speaker] || "Narrator"}: ${l.say}`).join("\n\n");
}

export const SCRIPT_RULES = `HOW TO READ THE SCRIPT: "Scene" lines describe the picture: draw what they ask for, as closely as the look allows, and copy them into "sceneNote". "Narrator:", "Alex:" and "Claude:" say who speaks: put that in "speaker". Neither ever goes into "spokenLine".`;

/** Scenes don't always match the script's lines one to one: each takes the name of the line its words came from. */
export function nameSpeakers(beats, script) {
  if (!isLabelled(script)) return beats;
  const words = (s) => ` ${(String(s || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(" ")} `;
  const lines = parseScript(script);
  let from = 0;
  return beats.map((b) => {
    const at = lines.findIndex((l, i) => i >= from && words(b.spokenLine).trim() && words(l.say).includes(words(b.spokenLine)));
    if (at < 0) return b;
    from = at;
    const { speaker, scene } = lines[at];
    return { ...b, speaker: speaker || "narrator", ...(b.sceneNote || !scene ? {} : { sceneNote: scene }) };
  });
}

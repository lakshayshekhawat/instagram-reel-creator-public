// Pop references: American shows and films, and English pop songs, that people in India know well.
// Never Hindi or other Indian-language ones. They go in the script and on screen, with the name in plain letters.
// A character's picture may be used when it makes the post funnier, but only one the owner added (lib/characters.mjs). Logos, lyrics and the songs' own sound are never used.

/** The owner's rule after a line that only borrowed Michael Scott's name (24 Dec 2026): fans must know the moment, or there is no reference. */
export const KNOWN_MOMENT = `THE TEST: point to one specific, famous moment or line that most people who know the show remember at once ("Ross shouting PIVOT with the sofa", "Michael Scott shouting I DECLARE BANKRUPTCY"), and make it mean the same thing as the line it sits in. A character's or show's name alone ("like Michael Scott, this boss skipped math") is not a reference. If you can't name the exact moment, aren't sure it happened, or it needs explaining, use none: no reference is always better than one people don't get.`;

export const SCREEN_REFS = [
  { from: "Friends", object: "sofa", say: ["We were on a break!", "Pivot!"], fits: "a pause, an excuse, a change of plan" },
  { from: "How I Met Your Mother", object: "umbrella", say: ["Wait for it...", "Challenge accepted"], fits: "a big reveal, a dare, waiting for the right one" },
  { from: "Breaking Bad", object: "flask", say: ["Say my name"], fits: "an experiment, a formula, getting very good at something" },
  { from: "Forrest Gump", object: "chocolates", say: ["You never know what you're gonna get"], fits: "luck, results that differ each time, sugar" },
  { from: "Inception", object: "spinningtop", say: ["Is this real?"], fits: "a demo that isn't real, a plan inside a plan" },
  { from: "The Office (US)", object: "", say: ["I declare BANKRUPTCY!"], fits: "office life, saying a thing without doing it" },
  { from: "The Big Bang Theory", object: "", say: ["Bazinga!"], fits: "a joke revealed, a clever trick" },
  { from: "Brooklyn Nine-Nine", object: "", say: ["Cool cool cool cool"], fits: "pretending to be fine" },
  { from: "Game of Thrones", object: "", say: ["Winter is coming"], fits: "a deadline, a warning" },
  { from: "The Terminator", object: "", say: ["I'll be back"], fits: "leaving, a comeback" },
];

/** Sent with every arrangement of a paper-cut reel or carousel. The guides carry the same rule into plans and scripts. */
export const REF_RULES = `POP REFERENCES: this audience loves them, but only the ones they recognise: at most two in the post, or none. ${KNOWN_MOMENT} If a spoken line names a show, film or song, show that one. Otherwise add one only if a famous moment from an American sitcom, series or film, or a hit English pop song, clearly fits. Show it with a look-alike thing beside a label or poster carrying its NAME in plain letters ("Friends", "Inception, 2010") or a few of its words. For example: ${SCREEN_REFS.map((r) => `${r.from}: ${[r.object && `object "${r.object}"`, r.say.map((s) => `"${s}"`).join(" or ")].filter(Boolean).join(", ")} (${r.fits})`).join("; ")}. A song: its title and singer on a label, never its lyrics. Not in the opening scene. A reference must fit the line and the page's topic; leave it out if none does. The spoken and approved words stay as they are. Quote only words you are sure of. Never a Hindi or other Indian-language film, show, song or line. A character's cutout is welcome when it makes the scene funnier, but only from the CHARACTER PICTURES list. Never a logo.`;

/** For whoever writes the words: the planner's brief, or a script made without one. */
export const SCRIPT_REF = `POP REFERENCE: if one passes the test below, put it in a line people hear or read (on a carousel, in a slide's headline or supporting line; never the first line), naming the show, film or song itself, not only a character: "Like Ross in Friends: we were on a break." Pick the one that fits this topic best from American shows and films, or English pop songs, that India knows well. Never a Hindi or other Indian-language one. Don't reach for the same show every time. If you describe the scene, it may show the character in a funny pose, with the show's name in plain letters. ${KNOWN_MOMENT}`;

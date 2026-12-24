// Two example pages, added on the first start to show how a page is filled in. Change or delete them on the Pages screen.
export const PAGE_PRESETS = [
  {
    name: "Build Page",
    handle: "buildpage",
    accent: "#F97316",
    defaultStyleId: "scrapbook-sticker-character",
    language: "english",
    postTime: "19:30",
    // One a day. The two presenter posts go out on Wednesday and Saturday.
    weekMix: { "paper-cut": 3, presenter: 2, carousel: 2 },
    niche: "Building small things with AI, and what goes wrong on the way",
    audience: "Curious people who build with AI but aren't engineers.",
    pillars: ["A dry-humour story about building with AI", "One annoying problem, one small build that fixed it", "Steal this: a prompt or setup worth saving"].join("\n"),
    facts: ["Example only: replace these with true facts about you. Scripts may use nothing else as fact.", "The host is called Alex."].join("\n"),
    learned: "",
  },
  {
    name: "Try Page",
    handle: "trypage",
    accent: "#8C84FF",
    defaultStyleId: "paper-grid-action",
    language: "english",
    postTime: "19:30",
    weekMix: { reel: 2, carousel: 1 },
    niche: "Fitness for beginners: running, gym, macros and eating well",
    audience: "People with desk jobs who are starting to exercise.",
    pillars: ["One new thing, honestly reported", "One skill broken into 3 cues", "A realistic day: work and one workout"].join("\n"),
    facts: "Example only: replace these with true facts about you.",
    learned: "",
  },
];

// Writes a project's script from an idea, with whichever AI is on. Used by the "Write script" button and the planner.
import { buildConfig, engineOrder, runWithAi } from "./ai-router.mjs";
import { lookStory } from "./collage.mjs";
import { generateStructuredScriptWithAi } from "./gemini.mjs";
import { activeBrief, briefText } from "./guides.mjs";
import { generateStructuredScriptOffline } from "./local-ai.mjs";
import { getPage } from "./pages.mjs";
import { nextCaptionFields } from "./post-caption.mjs";
import { getProject, saveProjectMeta } from "./projects.mjs";
import { recentShowsText } from "./recent-shows.mjs";
import { spokenText } from "./script-format.mjs";

export async function writeScript({ config, params, projectId = "", log = () => {} }) {
  const project = projectId ? getProject(projectId) : null;
  const page = getPage(project?.pageId);
  config = buildConfig(config, project?.buildWith);
  // The planner's edit brief, unless the owner has since changed the idea or the format.
  const brief = project?.format === params.format ? briefText(activeBrief(project, params.idea)) : "";
  let result;
  if (engineOrder(config).length) {
    try {
      result = await runWithAi(
        config,
        (ai) => generateStructuredScriptWithAi({ ai, ...params, facts: page?.facts || "", handle: page?.handle || "", brief, shows: recentShowsText({ pageId: project?.pageId, project }), labelled: params.format === "paper-cut" && ["field-notes", "real-places"].includes(project?.paperTheme) && project.characterOverlay !== "photos", story: params.format === "paper-cut" ? lookStory(project?.paperTheme, project?.characterOverlay) : "" }),
        { log },
      );
    } catch (err) {
      if (config.mode === "gemini" || config.strictAi) throw err;
    }
  }
  if (!result) result = await generateStructuredScriptOffline({ ollamaModel: config.ollamaModel, ...params });

  // Remembered so a new version can tell whether the owner has changed the script since.
  if (project && result?.script) saveProjectMeta(projectId, { lastAutoScript: result.script });

  // Fill the post caption from the idea + new script, unless the owner wrote their own.
  if (project) {
    const fields = nextCaptionFields({
      project: getProject(projectId) || project, // re-read: the owner may have typed meanwhile
      footer: page?.captionFooter || "",
      ai: result,
      idea: params.idea,
      script: params.format === "paper-cut" ? spokenText(result?.script) : result?.script || "",
      title: result?.title || project.title || "",
    });
    if (fields) {
      saveProjectMeta(projectId, fields);
      result = { ...result, postCaptionFilled: fields.postCaption };
    }
  }
  return result;
}

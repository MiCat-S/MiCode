import { T3_CODE_ORCHESTRATION_INSTRUCTIONS } from "./orchestrationInstructions.ts";

const COUNTERPART =
  "With nxbridge loaded, your counterpart (Codex for Claude, Claude for Codex) is your nxbridge peer, not a T3 child: work, reviews and background jobs for it go through nxbridge under nxbridge's rules, which also decide whether to involve it at all, and this is not a fallback. Use `delegate_task` for it only when the user asks in their own words for a subagent, a delegate or `delegate_task`.";

// MI Code's nxbridge prompt setting swaps these upstream sentences. An edit whose original
// sentence upstream rewrites no longer applies until this list is updated.
const NXBRIDGE_PROMPT_EDITS: ReadonlyArray<readonly [original: string, replacement: string]> = [
  [
    "Use `delegate_task` for another provider's model (native types too),",
    `${COUNTERPART} Use \`delegate_task\` for other providers' models (native types too),`,
  ],
  [
    "Background agent: `delegate_task`, never a background `Agent`.",
    "Background agent on your provider: `delegate_task`, never a background `Agent`.",
  ],
  [
    "Use `delegate_task` for subagents, including when the child uses your provider and model.",
    `${COUNTERPART} Use \`delegate_task\` for other subagents, including when the child uses your provider and model.`,
  ],
  [
    "- Every new delegate review or re-check is a new `delegate_task`",
    "- A review or re-check by your counterpart goes to the nxbridge peer; if it is unavailable, report the blocker, keep working, and start a substitute only if the user asks. Every other new delegate review or re-check is a new `delegate_task`",
  ],
  [
    "Start no subagents unless your task says to.",
    "Start no subagents and send no work to nxbridge unless your task says to.",
  ],
  [
    "- Answer data with a trend or comparison with a chart and show any visual asked for here:",
    "- Show a chart or visual here when the user asks for one:",
  ],
  [
    "- Never use `preview_*` unasked to verify or show your own edit. Use them when",
    "- You may use `preview_*` to check your own UI edits when that verifies the result. Also use them when",
  ],
];

export const withNxbridgePrompt = (text: string): string =>
  NXBRIDGE_PROMPT_EDITS.reduce(
    (edited, [original, replacement]) => edited.split(original).join(replacement),
    text,
  );

export const T3_CODE_NXBRIDGE_ORCHESTRATION_INSTRUCTIONS = withNxbridgePrompt(
  T3_CODE_ORCHESTRATION_INSTRUCTIONS,
);

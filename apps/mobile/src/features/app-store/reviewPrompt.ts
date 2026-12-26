import { createReviewPrompt } from "@t3tools/client-runtime/app-store";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { appAtomRegistry } from "../../state/atom-registry";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";

export const reviewPrompt = createReviewPrompt({
  load: () => {
    const preferences = appAtomRegistry.get(mobilePreferencesAtom);
    return AsyncResult.isSuccess(preferences)
      ? (preferences.value.reviewPrompt ?? null)
      : undefined;
  },
  save: (history) => {
    void runAtomCommand(appAtomRegistry, saveMobilePreferences, { reviewPrompt: history });
  },
  // MI Code ships outside the app stores, so there is no store listing to review.
  requestReview: async () => {},
});

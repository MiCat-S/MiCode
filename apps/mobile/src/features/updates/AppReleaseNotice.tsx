import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT } from "gt-react-native";

import { Toast } from "../../components/ui/Toast";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { availableAppReleaseAtom } from "./app-release";

/** Offers a newer phone package once per version; Settings → About keeps offering it. */
export function AppReleaseNotice(props: {
  readonly onCollapsedHeightChange: (height: number) => void;
}) {
  const gt = useGT();
  const release = useAtomValue(availableAppReleaseAtom);
  const preferences = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  // Until preferences load it is unknown whether this version was dismissed.
  if (
    release === null ||
    !AsyncResult.isSuccess(preferences) ||
    preferences.value.dismissedAppRelease === release.version
  ) {
    return null;
  }
  const dismiss = () => void savePreferences({ dismissedAppRelease: release.version });
  return (
    <Toast
      key={release.version}
      icon="arrow.down.circle"
      message={gt`MI Code ${{ version: release.version }} is available`}
      action={{
        label: gt({ context: "button, opens the page of a new app version" })`View`,
        onPress: () => {
          void tryOpenExternalUrl(release.url);
          dismiss();
        },
      }}
      dismissMode="swipe"
      onDismiss={dismiss}
      onCollapsedHeightChange={props.onCollapsedHeightChange}
    />
  );
}

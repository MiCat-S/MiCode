import { useAtom, useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT } from "gt-react-native";
import { useState } from "react";

import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRow } from "../../components/ui/ListRow";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { appReleaseCheckAtom, availableAppReleaseAtom } from "../updates/app-release";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

export function AppReleaseSection() {
  const gt = useGT();
  const [result, check] = useAtom(appReleaseCheckAtom);
  const release = useAtomValue(availableAppReleaseAtom);
  const preferences = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  // A launch check that failed offline is not worth an error the user did not ask for.
  const [asked, setAsked] = useState(false);
  const outcome =
    !asked || result.waiting
      ? undefined
      : AsyncResult.isFailure(result)
        ? gt`Could not check for updates.`
        : AsyncResult.isSuccess(result) && release === null
          ? gt`Up to date`
          : undefined;

  return (
    <SettingsSection title={gt`Updates`}>
      {release ? (
        <ListRow
          icon="arrow.down.circle"
          label={gt`MI Code ${{ version: release.version }} is available`}
          description={gt`Open the release page to see what changed and download it.`}
          onPress={() => void tryOpenExternalUrl(release.url)}
        />
      ) : null}
      <ListActionRow
        icon="arrow.clockwise"
        label={gt`Check for updates`}
        description={outcome}
        loading={result.waiting}
        onPress={() => {
          setAsked(true);
          check();
        }}
      />
      <SettingsSwitchRow
        icon="bell.badge"
        label={gt`Check for updates automatically`}
        subtitle={gt`Looks for a new version on GitHub when the app starts.`}
        disabled={!AsyncResult.isSuccess(preferences)}
        value={
          AsyncResult.isSuccess(preferences) && preferences.value.checkForAppReleases !== false
        }
        onValueChange={(checkForAppReleases) => void savePreferences({ checkForAppReleases })}
      />
    </SettingsSection>
  );
}

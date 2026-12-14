import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { ScopedSwitch } from "./ScopedSwitch";
import { useSettingsScope } from "./SettingsScopeContext";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

export function NxbridgePromptSettingsRow() {
  const setting = useSearchableSetting();
  const gt = useGT();
  const { connectedEnvironments } = useSettingsScope();
  const { nxbridgePrompt } = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const supported = connectedEnvironments.every(
    (environment) =>
      environment.serverConfig?.environment.capabilities.nxbridgePromptSetting === true,
  );
  return (
    <SettingsRow
      {...setting("nxbridge-prompt")}
      serverScoped
      settingKeys={["nxbridgePrompt"]}
      description={gt`Claude and Codex send work meant for each other to their nxbridge partner, and start a subagent only when you ask for one. Charts appear only when you ask, and agents may check their own UI edits in the preview. Codex follows it from its next message; Claude sessions pick it up after a restart.`}
      status={supported ? undefined : gt`Update the selected environments to use this setting.`}
      resetAction={
        supported && nxbridgePrompt !== DEFAULT_SERVER_SETTINGS.nxbridgePrompt ? (
          <SettingResetButton
            ariaLabel={gt`Reset nxbridge collaboration to default`}
            onClick={() =>
              updateSettings({ nxbridgePrompt: DEFAULT_SERVER_SETTINGS.nxbridgePrompt })
            }
          />
        ) : null
      }
      control={
        <ScopedSwitch
          settingKeys={["nxbridgePrompt"]}
          checked={nxbridgePrompt}
          disabled={!supported}
          onCheckedChange={(checked) => updateSettings({ nxbridgePrompt: Boolean(checked) })}
          aria-label={gt`Use the nxbridge collaboration prompt`}
        />
      }
    />
  );
}

import { createServiceSupabaseClient } from "../../../lib/api/supabase";
import { PLATFORM_SETTINGS_ID } from "../../../lib/self-practice/release-gate";
import { PlatformSettingsForm } from "./platform-settings-form";

export default async function AdminSettingsPage() {
  const service = createServiceSupabaseClient();
  const setting = await service
    .from("platform_settings")
    .select("self_practice_enabled")
    .eq("id", PLATFORM_SETTINGS_ID)
    .single();

  if (setting.error) throw setting.error;

  return (
    <div className="content-stack">
      <div>
        <div className="eyebrow">Admin</div>
        <h1>Platform settings</h1>
        <p className="diagnosis-muted">Control beta-facing product availability.</p>
      </div>
      <PlatformSettingsForm initialEnabled={setting.data.self_practice_enabled} />
    </div>
  );
}

import PageHeader from "@/src/components/PageHeader";
import { LogoutButton } from "@/src/features/auth/components/LogoutButton";
import DataPortabilityButtons from "./components/DataPortabilityButtons";
import GoalsForm from "./components/GoalsForm";
import PreferencesCard from "./components/PreferencesCard";
import { SettingsRow, SettingsSection } from "./components/SettingsSection";
import { getPersonas } from "@/src/features/ai/queries";
import { CookieSettingsCard } from "@/src/features/cookie-consent/components/CookieSettingsCard";

export default async function SettingsPage() {
  const personasResponse = await getPersonas();
  const personas = personasResponse.success ? personasResponse.data : [];

  return (
    <div className="page flex flex-col gap-8">
      <PageHeader title="Settings" />
      <PreferencesCard personas={personas} />
      <GoalsForm />
      <DataPortabilityButtons />
      <CookieSettingsCard />
      <SettingsSection title="Account">
        <SettingsRow label="Signed in on this device">
          <LogoutButton />
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}

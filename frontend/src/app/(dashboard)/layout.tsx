import "../globals.css";
import { Toaster } from "@/src/components/ui/sonner";

import AppNav from "@/src/components/AppNav";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DemoBanner } from "@/src/features/auth/components/DemoBanner";
import { getSessionOwnerId } from "@/src/features/auth/session";
import { WorkoutOwnerGuard } from "@/src/features/workout/components/WorkoutOwnerGuard";
import { getProfileResponse } from "@/src/features/profile/queries";
import { DEFAULT_PROFILE } from "@/src/features/profile/types";
import RestAlertSync from "@/src/features/notifications/components/RestAlertSync";
import { ProfileProvider } from "@/src/features/profile/components/ProfileProvider";

export const metadata: Metadata = {
  manifest: "/manifest.json",
  title: "Gains | Fitness Tracker",
  description: "Track your workouts with Gains",
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
  exercises,
}: Readonly<{
  children: React.ReactNode;
  exercises: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const isDemo = cookieStore.get("demo_session")?.value === "1";
  const ownerId = getSessionOwnerId(cookieStore.get("access_token")?.value);
  const profileResponse = await getProfileResponse();
  if (!isDemo && profileResponse.success && !profileResponse.data.onboardedAt) {
    redirect("/onboarding");
  }
  const profile = profileResponse.success
    ? profileResponse.data
    : DEFAULT_PROFILE;

  return (
    <ProfileProvider profile={profile}>
      <Toaster position="top-right" theme="dark" richColors closeButton />
      <WorkoutOwnerGuard ownerId={ownerId} />
      <RestAlertSync />

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="flex h-dvh flex-col lg:flex-row">
        <main id="main" className="no-scrollbar min-h-0 flex-1 overflow-auto">
          {isDemo && <DemoBanner />}
          {children}
        </main>
        <AppNav />
      </div>

      {exercises}
    </ProfileProvider>
  );
}

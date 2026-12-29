// Mounts the profile owner and dashboard shell with a test-supplied SSO verification result.
import { createRoot } from "react-dom/client";
import { AppFrame } from "../../app/_chrome/app-frame";
import { ProfileView } from "../../app/account/profile/profile-view";
import { useProfile, type VerifiedPasswordSetup } from "../../app/account/profile/use-profile";
import { ToastProvider } from "../../components/feedback/toast";

declare global {
  interface Window {
    verifiedPasswordSetup?: VerifiedPasswordSetup;
  }
}

function ProfilePasswordFixture() {
  const profile = useProfile(window.verifiedPasswordSetup);
  return <ProfileView {...profile} />;
}

createRoot(document.getElementById("fixture")!).render(
  <ToastProvider>
    <AppFrame group="account"><ProfilePasswordFixture /></AppFrame>
  </ToastProvider>,
);

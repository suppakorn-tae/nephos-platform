// Mounts G14 with the profile owner; the view renders inside the route shell.
"use client";

import { ProfileView } from "./profile-view";
import { useProfile } from "./use-profile";

export default function AccountProfile() {
  const profile = useProfile();
  return <ProfileView {...profile} />;
}

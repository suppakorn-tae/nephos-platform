// Mounts G15 with the SSH key owner; the view renders inside the route shell.
"use client";

import { SshKeysView } from "./ssh-keys-view";
import { useSshKeys } from "./use-ssh-keys";

export default function AccountSshKeys() {
  const keys = useSshKeys();
  return <SshKeysView {...keys} />;
}

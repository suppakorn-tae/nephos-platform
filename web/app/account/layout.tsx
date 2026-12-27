import type { ReactNode } from "react";
import { AppFrame } from "../_chrome/app-frame";

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AppFrame group="account">{children}</AppFrame>;
}

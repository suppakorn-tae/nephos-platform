import type { ReactNode } from "react";
import { AppFrame } from "../_chrome/app-frame";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AppFrame group="admin">{children}</AppFrame>;
}

// Provides the document structure for the static dashboard.
import "./dashboard.css";
import { ToastProvider } from "../components/feedback/toast";

/** @param {{ children: import("react").ReactNode }} props */
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}

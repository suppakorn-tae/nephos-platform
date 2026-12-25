// Provides the document structure for the static dashboard.
import "./dashboard.css";
import { ToastProvider } from "../components/feedback/toast";

// Run before the body is parsed so the static export can honor a stored override on first paint.
const themeBootstrap = `
  try {
    const preference = localStorage.getItem("nephos.theme");
    if (preference === "light" || preference === "dark") {
      document.documentElement.dataset.theme = preference;
    }
  } catch {
    // When storage is blocked, CSS still follows the system theme.
  }
`;

/** @param {{ children: import("react").ReactNode }} props */
export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootstrap }} /></head>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}

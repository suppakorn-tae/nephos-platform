// Renders the shared F6 banner and the page below it.
import type { ReactNode } from "react";
import "./app-shell.css";

export type AppShellProps = {
  /** Side-menu trigger or collapsed navigation. */
  menu?: ReactNode;
  menuPlacement?: "bar" | "rail";
  /** Services trigger; G7 fills it. */
  services?: ReactNode;
  /** Project switcher (G9). */
  project?: ReactNode;
  /** Search field; G10 fills it. */
  search?: ReactNode;
  /** Cluster status pill; A2 fills it. */
  cluster?: ReactNode;
  /** Notification bell (G11). */
  notifications?: ReactNode;
  /** Help menu (G12). */
  help?: ReactNode;
  /** Account menu (G13). */
  account?: ReactNode;
  /** An extra top-bar action after the account slot, such as the directory's Administration link. */
  extra?: ReactNode;
  /**
   * Where the logo goes. Omitted renders the mark without a link, so a surface that had no
   * logo target keeps its existing keyboard order.
   */
  logoHref?: string;
  children?: ReactNode;
};

function hasSlot(content: ReactNode) {
  return content != null && typeof content !== "boolean";
}

export function AppShell({
  menu, menuPlacement = "bar", services, project, search, cluster, notifications, help, account, extra, logoHref, children,
}: AppShellProps) {
  const hasEnd = [cluster, notifications, help, account, extra].some(hasSlot);
  const hasRail = menuPlacement === "rail" && hasSlot(menu);
  const mark = <img src="/nephos.svg" width="88" height="20" alt={logoHref ? "" : "Nephos"} />;

  return <>
    <header className="app-shell-bar" aria-label="Console">
      {menuPlacement === "bar" && hasSlot(menu) && <div className="app-shell-slot" data-slot="menu">{menu}</div>}
      {logoHref
        ? <a className="app-shell-logo" href={logoHref} aria-label="Nephos home">{mark}</a>
        : <span className="app-shell-logo">{mark}</span>}
      {hasSlot(services) && <div className="app-shell-slot" data-slot="services">{services}</div>}
      {hasSlot(project) && <div className="app-shell-slot app-shell-project" data-slot="project">{project}</div>}
      {hasSlot(search) && <div className="app-shell-slot app-shell-search" data-slot="search">{search}</div>}
      {hasEnd && <div className="app-shell-end">
        {hasSlot(cluster) && <div className="app-shell-slot" data-slot="cluster">{cluster}</div>}
        {hasSlot(notifications) && <div className="app-shell-slot" data-slot="notifications">{notifications}</div>}
        {hasSlot(help) && <div className="app-shell-slot" data-slot="help">{help}</div>}
        {/* Scope the account menu's identity header to its own section. */}
        {hasSlot(account) && <section className="app-shell-slot" data-slot="account">{account}</section>}
        {hasSlot(extra) && <div className="app-shell-slot" data-slot="extra">{extra}</div>}
      </div>}
    </header>
    {hasRail ? <div className="app-shell-with-rail">
      {menu}
      <div className="app-shell-page">{children}</div>
    </div> : children}
  </>;
}

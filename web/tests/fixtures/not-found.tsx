// Mounts T12 from a resource link and supplies the owner’s observed result and recovery actions.
import "../../app/dashboard.css";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { AppShell } from "../../components/app-shell";
import { NotFound } from "../../components/feedback/not-found";
import { NavRail } from "../../components/nav-rail";

type Fixture = {
  projectName: string;
  service: "orbs" | "volumes";
  listLabel: string;
  requestedLabel?: string;
  result: "not-found" | "available";
  detail: string;
  canSearchProjects: boolean;
};

const fixture = globalThis as typeof globalThis & { fixture: Fixture; actions: string[] };
fixture.actions = [];

function FixturePage() {
  const [view, setView] = useState(() => location.hash);
  const destination = useRef<HTMLHeadingElement>(null);
  const { projectName, service, listLabel, requestedLabel, result, detail, canSearchProjects } = fixture.fixture;
  const resourceLink = requestedLabel ?? "Resource details";
  const openingResource = view === "#details";
  const searching = view === "#search" && canSearchProjects;
  const missing = openingResource && result === "not-found";
  const services = serviceCatalogue.filter(entry => entry.id === service);
  const glyph = <span className="services-menu-icon" data-service={service} aria-hidden="true" />;

  useEffect(() => {
    const navigate = () => setView(location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    if (view && !missing) destination.current?.focus();
  }, [view, missing]);

  return <AppShell menuPlacement="rail"
    menu={matchMedia("(min-width: 48rem)").matches && <NavRail label="Project navigation"
      items={[{ id: service, label: listLabel, href: "#list", group: "Project services", current: "page", icon: glyph }]}
      onActivate={() => {}} />}
    services={<ServicesMenu catalogue={services} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => { location.hash = "#list"; }} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}>
    <main className="t12-fixture">
      <p className="t12-crumb">{projectName} <span aria-hidden="true">›</span> <a href="#list">{listLabel}</a>
        {openingResource && <> <span aria-hidden="true">›</span> {resourceLink}</>}
      </p>
      <h1 ref={destination} tabIndex={-1}>{openingResource ? resourceLink : searching ? "Project search" : listLabel}</h1>
      {missing ? <NotFound requestedLabel={requestedLabel} listLabel={listLabel} icon={glyph}
        onBackToList={() => { fixture.actions.push("back"); location.hash = "#list"; }}
        onSearchProjects={canSearchProjects ? () => { fixture.actions.push("search"); location.hash = "#search"; } : undefined} />
        : openingResource ? <p>{detail}</p>
        : searching ? <p role="status">No matches in your accessible projects.</p>
        : <a href="#details">{resourceLink}</a>}
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<FixturePage />);

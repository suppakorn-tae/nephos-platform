// Mounts O25 from an O8 incident owner with synthetic responses.
import { Bell, ChartLine } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { AcknowledgeIncident } from "../../app/project/monitoring/acknowledge-incident";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { StatusBadge } from "../../components/ui/status-badge";
import type { Incident } from "../../data/contract";

type Target = Parameters<ComponentProps<typeof AcknowledgeIncident>["onAcknowledge"]>[0];
type Result = { incident: Incident } | { failure: string; canAcknowledge?: boolean };

declare global {
  var o25Fixture: { project: string; projectName: string; incident: Incident; canAcknowledge: boolean };
  var submitAcknowledgement: (target: Target) => Promise<Result>;
}

function IncidentFixture() {
  const data = globalThis.o25Fixture;
  const [incident, setIncident] = useState(data.incident);
  const [canAcknowledge, setCanAcknowledge] = useState(data.canAcknowledge);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    if (!open && (!canAcknowledge || incident.status !== "open")) heading.current?.focus();
  }, [open, canAcknowledge, incident.status]);

  async function acknowledge(target: Target) {
    setPending(true);
    setFailure(undefined);
    const result = await globalThis.submitAcknowledgement(target);
    setPending(false);
    if ("failure" in result) {
      setFailure(result.failure);
      setCanAcknowledge(result.canAcknowledge ?? canAcknowledge);
      return;
    }
    setIncident(result.incident);
    setOpen(false);
  }

  return <AppShell menuPlacement="rail" project={data.projectName}
    menu={<NavRail label="Monitoring" onActivate={() => {}} items={[
      { id: "metrics", label: "Metrics explorer", href: "/project/metrics/", icon: <ChartLine size={16} />, group: "Monitoring" },
      { id: "alerts", label: "Alerts", href: "/project/alerts/", icon: <Bell size={16} />, group: "Monitoring", current: "location" },
    ]} />}>
    <main style={{ padding: "var(--gutter)", overflowWrap: "anywhere" }}>
      <p>{data.projectName} › Monitoring › Alerts</p>
      <h1 ref={heading} tabIndex={-1}>{incident.message}</h1>
      <StatusBadge variant={incident.status === "open" ? "warning" : "info"}>{incident.status}</StatusBadge>
      <section aria-label="Incident" style={{ marginBlockStart: "var(--panel-gap)" }}>
        <dl>
          <dt>Policy</dt>
          <dd>{incident.policy?.name ?? "Unavailable"}</dd>
          <dt>Started</dt>
          <dd><time dateTime={incident.raised_at}>{incident.raised_at}</time></dd>
        </dl>
        <AcknowledgeIncident project={data.project} incident={incident} canAcknowledge={canAcknowledge}
          open={open} pending={pending} failure={failure} onOpenChange={next => {
            setFailure(undefined);
            setOpen(next);
          }} onAcknowledge={acknowledge} />
      </section>
    </main>
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<IncidentFixture />);

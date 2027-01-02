// Shared frame, step indicator and quota summary for the Create Orb screens.
"use client";

import { TriangleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import type { QuotaLine, QuotaResource, Ref } from "../../../data/contract";
import "./create-orb.css";

// Local projection of the createOrb 422 Violation entries (field, code, message, limit,
// requested, used). The generated web binding does not carry createOrb yet; replace this
// with the generated contract type once the dashboard generator includes it.
export type OrbViolation = {
  /** JSON pointer into the createOrb request body, e.g. /size/ram_mib. Absent when no single field owns the error. */
  field?: string;
  code: string;
  message: string;
  limit?: number;
  requested?: number;
  used?: number;
};

/** Request-body pointers the Create Orb screens map onto their own fields. */
export const ORB_PROBLEM_FIELDS = {
  vcpu: "/size/millivcpu",
  ram: "/size/ram_mib",
  node: "/node_id",
} as const;

type LayoutProps = {
  project: Ref;
  steps: readonly { label: string; current: boolean }[];
  failure?: readonly string[];
  /** Server violations the form still has to fix; rendered as the C9 refusal alert. */
  problems?: readonly OrbViolation[];
  className?: string;
  onBackToProject: (project: string) => void;
  onBackToOrbs: (project: string) => void;
  children: ReactNode;
};

export function CreateOrbLayout({ project, steps, failure, problems, className, onBackToProject, onBackToOrbs, children }: LayoutProps) {
  const unmapped = (problems ?? []).filter(problem => !problem.field).map(problem => problem.message);
  return <main className={className ? `create-orb ${className}` : "create-orb"}>
    <nav aria-label="Breadcrumb" className="create-orb-path">
      <Button className="create-orb-link" onClick={() => onBackToProject(project.id)}>{project.name}</Button>
      <span aria-hidden="true">›</span>
      <Button className="create-orb-link" onClick={() => onBackToOrbs(project.id)}>Orbs</Button>
      <span aria-hidden="true">›</span>
      <span aria-current="page">Create Orb</span>
    </nav>
    <h1>Create Orb</h1>
    <p className="create-orb-intro">Most fields have defaults. Change what you need, then create.</p>
    {failure?.length
      ? <div className="create-orb-failure"><ValidationMessage scope="form" messages={failure} /></div>
      : null}
    <div className="create-orb-layout">
      <ol className="create-orb-steps" aria-label="Create Orb steps">
        {steps.map((step, index) => <li key={step.label}
          data-state={step.current ? "current" : "upcoming"}
          aria-current={step.current ? "step" : undefined}>
          <span className="create-orb-step-number" aria-hidden="true">{index + 1}</span>
          {step.label}
        </li>)}
      </ol>
      {problems?.length
        ? <div className="create-orb-refusal" role="alert">
            <TriangleAlert size={16} aria-hidden="true" className="create-orb-refusal-icon" />
            <div className="create-orb-refusal-body">
              <p>
                <strong>Nephos can't create this Orb yet.</strong>{" "}
                Fix the {problems.length} problem{problems.length === 1 ? "" : "s"} below.
              </p>
              {unmapped.length ? <ValidationMessage messages={unmapped} /> : null}
            </div>
          </div>
        : null}
      {children}
    </div>
  </main>;
}

const quotaOrder: readonly QuotaResource[] = ["millivcpu", "ram_mib", "public_ip"];
const quotaLabels: Record<QuotaResource, string> = {
  millivcpu: "vCPU", ram_mib: "RAM", disk_gib: "Root disk", public_ip: "Pseudo public IPs",
  orbs: "Orbs", sparks: "Sparks", cubes: "Cubes",
};

function formatAmount(value: number) {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function quotaBar(line: QuotaLine) {
  const scale = line.resource === "millivcpu" ? 1000 : line.resource === "ram_mib" ? 1024 : 1;
  const suffix = line.resource === "ram_mib" ? " GiB" : "";
  const used = formatAmount(line.used / scale);
  const cap = line.cap === null ? null : formatAmount(line.cap / scale);
  return {
    resource: line.resource,
    label: quotaLabels[line.resource],
    text: cap === null ? `${used} · no cap${suffix}` : `${used} of ${cap}${suffix}`,
    percent: line.cap !== null && line.cap > 0 ? Math.min(100, (100 * line.used) / line.cap) : null,
    over: line.cap !== null && line.used > line.cap,
  };
}

type SummaryProps = {
  projectName: string;
  quotaAfter?: readonly QuotaLine[];
  /** Server violations still open; the note switches from "ready" to the fix count. */
  problems?: readonly OrbViolation[];
  values: {
    name: string;
    image: string;
    size: string;
    rootDisk: string;
    network: string;
    publicIp: string;
    sshKeys: string;
    node: string;
  } & ({ sshPassword: "Set" | "Not set" } | { consolePassword: string });
  children: ReactNode;
};

export function CreateOrbSummary({ projectName, quotaAfter, problems, values, children }: SummaryProps) {
  const id = useId();
  const bars = quotaOrder
    .map(resource => quotaAfter?.find(line => line.resource === resource))
    .filter((line): line is QuotaLine => line !== undefined)
    .map(quotaBar);

  return <aside className="create-orb-summary" aria-labelledby={`${id}-summary`}>
    <h2 id={`${id}-summary`}>Summary</h2>
    <dl className="create-orb-summary-lines">
      <div><dt>Name</dt><dd>{values.name}</dd></div>
      <div><dt>Image</dt><dd>{values.image}</dd></div>
      <div><dt>Size</dt><dd>{values.size}</dd></div>
      <div><dt>Root disk</dt><dd>{values.rootDisk}</dd></div>
      <div><dt>Network</dt><dd>{values.network}</dd></div>
      <div><dt>Pseudo public IP</dt><dd>{values.publicIp}</dd></div>
      <div><dt>SSH keys</dt><dd>{values.sshKeys}</dd></div>
      {"sshPassword" in values
        ? <div><dt>SSH password</dt><dd>{values.sshPassword}</dd></div>
        : <div><dt>Console password</dt><dd>{values.consolePassword}</dd></div>}
      <div><dt>Node</dt><dd>{values.node}</dd></div>
    </dl>
    {bars.length
      ? <section className="create-orb-after" aria-labelledby={`${id}-after`}>
          <h3 id={`${id}-after`}>{projectName} after this Orb</h3>
          {bars.map(bar => <div className="create-orb-bar" key={bar.resource}>
            <span className="create-orb-bar-label">{bar.label}</span>
            <span className="create-orb-bar-value">{bar.text}</span>
            {bar.percent === null
              ? null
              : <span className="create-orb-meter" data-state={bar.over ? "over" : undefined} aria-hidden="true">
                  <span style={{ width: `${bar.percent}%` }} />
                </span>}
          </div>)}
          {problems?.length
            ? <p className="create-orb-after-note create-orb-after-note-problems">
                Fix {problems.length} problem{problems.length === 1 ? "" : "s"} to create.
              </p>
            : <p className="create-orb-after-note">Usually ready in under a minute.</p>}
        </section>
      : null}
    {children}
  </aside>;
}

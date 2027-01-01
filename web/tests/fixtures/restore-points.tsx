// Exercises S10, S20, S21, S32, S33 and S34 with a test owner for restore-point reads and action intents.
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { Archive, Camera, LayoutGrid } from "lucide-react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { BackupDeletion, type BackupDeletionOperation } from "../../app/project/backups/backup-progress";
import { DeleteRestorePoint } from "../../app/project/backups/delete-restore-point";
import { ReplaceDisks, type ReplacementOrb, type RestoreDiskMapping } from "../../app/project/backups/replace-disks";
import { RestoreFailed, RestoreProgress, type RestoreOperationSummary, type RestoreProgressMode, type RestoreProgressState } from "../../app/project/backups/restore-progress";
import { RestorePointsView, type RestoreNode, type RestorePoint } from "../../app/project/backups/restore-points-view";
import { RestoreDrawer, type RestoreDraft } from "../../app/project/backups/restore-drawer";
import { AppShell } from "../../components/app-shell";
import { NavRail, type NavRailItem } from "../../components/nav-rail";
import { Input } from "../../components/ui/input";

type View = ComponentProps<typeof RestorePointsView>;
type Ready = Extract<View["state"], { kind: "ready" }>;
type Mode = "ready" | "error" | "denied";
type Data = {
  projectId: string; projectName: string; mode: Mode; canWrite: boolean;
  pageSize: number; orderBy: Ready["query"]["order_by"]; now: string;
  nodes: readonly RestoreNode[];
  orbStates: Record<string, "running" | "stopped" | "unknown">;
  downNode?: string;
  rows: readonly RestorePoint[];
  deletion?: { operation: BackupDeletionOperation | null; canView: boolean };
  replacement?: { orb: ReplacementOrb; mappings: readonly RestoreDiskMapping[]; eligible: boolean };
  /** Optional S33/S34 owner state: the accepted operation, view permission and reviewed names. */
  progress?: {
    operation: RestoreOperationSummary | null;
    canView: boolean;
    orbName?: string;
    newOrbName?: string;
    sourceOrbName?: string;
    /** When the owner observes a failed operation, S34 replaces S33. */
    showFailureDrawer?: boolean;
  };
};

declare global {
  var s10Fixture: Data;
  var s10Events: unknown[];
  var s32UpdateOperation: (operation: BackupDeletionOperation) => void;
  var s33UpdateOperation: (operation: RestoreOperationSummary) => void;
}

function Fixture() {
  const data = globalThis.s10Fixture;
  const { projectId, projectName } = data;
  const [mode, setMode] = useState<Mode | undefined>(() =>
    location.pathname === "/project/backups/restore-points/" ? data.mode : undefined);
  const [query, setQuery] = useState<Ready["query"]>({ q: "", orb: "", since: "30d", order_by: data.orderBy, page_size: data.pageSize });
  const [offset, setOffset] = useState(0);
  const [target, setTarget] = useState<string | undefined>();
  const [replacementStep, setReplacementStep] = useState<"review" | "returned">();
  const [deleteTarget, setDeleteTarget] = useState<string | undefined>();
  const [trackingDeletion, setTrackingDeletion] = useState<RestorePoint>();
  const [deletionOperation, setDeletionOperation] = useState<BackupDeletionOperation | null>(null);
  const [trackingRestore, setTrackingRestore] = useState<RestoreProgressMode>();
  const [restoreOperation, setRestoreOperation] = useState<RestoreOperationSummary | null>(data.progress?.operation ?? null);
  const [draft, setDraft] = useState<RestoreDraft>({ new_orb_name: "", node_id: "" });
  const heading = useRef<HTMLHeadingElement>(null);
  const entry = useRef<HTMLAnchorElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = mode !== undefined;

  useLayoutEffect(() => {
    if (open) heading.current?.focus();
    else entry.current?.focus();
  }, [open]);

  useLayoutEffect(() => {
    globalThis.s32UpdateOperation = setDeletionOperation;
    globalThis.s33UpdateOperation = setRestoreOperation;
  }, []);

  function read() {
    globalThis.s10Events.push({ kind: "listBackups", projectId });
    setMode(data.mode);
  }

  function enter() {
    history.replaceState(null, "", `/project/backups/restore-points/?project=${encodeURIComponent(projectId)}`);
    read();
  }

  const onAction: View["onAction"] = action => {
    globalThis.s10Events.push(action);
    if (action.kind === "refresh") read();
    if (action.kind === "exit") {
      history.replaceState(null, "", "/project/overview/");
      setMode(undefined);
      setTarget(undefined);
      setDeleteTarget(undefined);
    }
    if (action.kind === "restore") {
      setReplacementStep(undefined);
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const backup = data.rows.find(row => row.id === action.backupId);
      setDraft({ new_orb_name: `${backup?.workload?.name ?? "orb"}-restore`, node_id: data.nodes[0]?.id ?? "" });
      setTarget(action.backupId);
    }
    if (action.kind === "reviewDelete") {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDeleteTarget(action.backupId);
    }
  };

  const cutoff = Date.parse(data.now) - 30 * 86_400_000;
  const rows = data.rows.filter(row =>
    (!query.orb || row.workload?.id === query.orb) &&
    (!query.since || (row.finished_at != null && Date.parse(row.finished_at) >= cutoff)) &&
    (row.workload?.name ?? "").toLowerCase().includes(query.q.toLowerCase()))
    .sort((a, b) => {
      const left = a.workload?.name ?? "";
      const right = b.workload?.name ?? "";
      return query.order_by === "orb" ? left.localeCompare(right) : right.localeCompare(left);
    });
  const end = offset + query.page_size;
  const orbs = [...new Map(data.rows.filter(row => row.workload).map(row => [row.workload!.id, row.workload!])).values()];
  const ready: Ready = {
    kind: "ready",
    result: { items: rows.slice(offset, end), total_size: rows.length, next_page_token: end < rows.length ? String(end) : null },
    query, orbs, now: data.now, offset, pageNumber: offset / query.page_size + 1,
    previousPageToken: offset > 0 ? String(offset - query.page_size) : undefined,
    allowedActions: row => data.canWrite && row.state === "succeeded" && row.manifest_verified ? ["restore", "deleteBackup"] : [],
    onQueryChange: next => { globalThis.s10Events.push(next); setQuery(next); setOffset(0); },
    onPage: token => { globalThis.s10Events.push({ kind: "page", token }); setOffset(Number(token)); },
  };
  const state: View["state"] = mode === "error"
    ? { kind: "error", instruction: "Try reading restore points again.", requestId: "s10-list-failed" }
    : mode === "denied" ? { kind: "denied", instruction: "Ask a project owner to restore access." }
    : ready;
  const backup = data.rows.find(row => row.id === target);
  const backupToDelete = data.rows.find(row => row.id === deleteTarget);

  const items: NavRailItem[] = [
    { id: "backups", label: "Backups", href: "/project/backups/restore-points/", icon: <Archive size={16} />,
      group: "Storage", current: open ? "page" : undefined },
    { id: "snapshots", label: "Snapshots", href: "/project/snapshots/", icon: <Camera size={16} />, group: "Storage" },
    { id: "overview", label: "Project overview", href: "/project/overview/", icon: <LayoutGrid size={16} />, group: "Project" },
  ];

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="Storage navigation" items={items} onActivate={(item, event) => {
      event.preventDefault();
      if (item.id === "backups") {
        entry.current = event.currentTarget;
        enter();
      } else if (item.id === "overview") onAction({ kind: "exit", projectId });
    }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={(id, event) => { if (id === "backups") { event?.preventDefault(); enter(); } }} onToggleFavorite={() => {}} />}
    project={<span>{projectName}</span>}
    search={<Input className="form-field-control" aria-label="Search console" placeholder="Search resources, services and docs" />}
  >
    {open ? <>
      <RestorePointsView projectName={projectName} projectId={projectId} state={state} onAction={onAction} headingRef={heading} />
      {backupToDelete && <DeleteRestorePoint projectId={projectId} backup={backupToDelete} now={data.now}
        canDelete={ready.allowedActions(backupToDelete).includes("deleteBackup")} returnFocus={opener}
        onCancel={() => setDeleteTarget(undefined)}
        onDelete={intent => {
          globalThis.s10Events.push({ kind: "deleteBackup", ...intent });
          setDeleteTarget(undefined);
          if (data.deletion) {
            setDeletionOperation(data.deletion.operation);
            setTrackingDeletion(backupToDelete);
          }
        }} />}
      {trackingDeletion && <BackupDeletion backup={trackingDeletion} operation={deletionOperation}
        returnFocus={opener} onClose={() => setTrackingDeletion(undefined)}
        onViewOperation={data.deletion?.canView
          ? operationId => globalThis.s10Events.push({ kind: "viewOperation", operationId })
          : undefined} />}
      {backup && replacementStep !== "review" && <RestoreDrawer backup={backup} orb={backup.workload!}
        sourceState={data.orbStates[backup.workload?.id ?? ""] ?? "running"} downNode={data.downNode}
        nodes={data.nodes} now={data.now} draft={draft}
        canRestore={data.canWrite && backup.state === "succeeded" && backup.manifest_verified}
        returnFocus={opener} onDraftChange={setDraft}
        focusReplaceOnOpen={replacementStep === "returned"}
        onRestore={request => {
          globalThis.s10Events.push({ kind: "restoreBackup", projectId, backupId: backup.id, ...request });
          if (data.progress) {
            setRestoreOperation(data.progress.operation);
            setTarget(undefined);
            setTrackingRestore(request.mode);
          }
        }}
        onReviewReplace={() => {
          globalThis.s10Events.push({ kind: "reviewReplace", projectId, backupId: backup.id });
          if (data.replacement) setReplacementStep("review");
        }}
        onCancel={() => setTarget(undefined)} />}
      {backup && replacementStep === "review" && data.replacement &&
        <ReplaceDisks projectId={projectId} backup={backup} now={data.now}
          orb={data.replacement.orb} mappings={data.replacement.mappings}
          canReplace={data.canWrite && data.replacement.eligible} returnFocus={opener}
          onCancel={() => setReplacementStep("returned")}
          onReplace={intent => {
            globalThis.s10Events.push({ kind: "restoreBackup", ...intent });
            setTarget(undefined);
            setReplacementStep(undefined);
            if (data.progress) {
              setRestoreOperation(data.progress.operation);
              setTrackingRestore("replace");
            }
          }} />}
      {trackingRestore && data.progress && (() => {
        const restoreState: RestoreProgressState = {
          operation: restoreOperation,
          orbName: data.progress.orbName, newOrbName: data.progress.newOrbName,
          sourceOrbName: data.progress.sourceOrbName,
          onViewOperation: data.progress.canView
            ? input => globalThis.s10Events.push({ kind: "viewOperation", operationId: input.operation })
            : undefined,
        };
        // S31-style switch: once the owner observes a failed operation, S34 replaces S33.
        return data.progress.showFailureDrawer && restoreOperation?.state === "failed"
          ? <RestoreFailed mode={trackingRestore} state={restoreState}
            returnFocus={opener} onClose={() => setTrackingRestore(undefined)} />
          : <RestoreProgress mode={trackingRestore} state={restoreState}
            returnFocus={opener} onClose={() => setTrackingRestore(undefined)} />;
      })()}
    </> : <main className="route-shell"><h1>Project overview</h1></main>}
  </AppShell>;
}

globalThis.s10Events = [];
createRoot(document.getElementById("fixture")!).render(<Fixture />);

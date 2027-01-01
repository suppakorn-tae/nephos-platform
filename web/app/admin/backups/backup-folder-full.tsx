// A71 presents an owner-confirmed destination failure from admin backup history.
"use client";

import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import type { Ref } from "../../../data/contract";
import "../../project/operations/operations.css";
import { backupCapacity } from "./backup-capacity";
import type { BackupDestination, BackupRun } from "./backups-view";
import "./backup-folder-full.css";

// Replace local projections when bindings include listBackupRuns and listBackupDestinations.
// totalBytes is a separate capacity observation supplied by the feature owner.
type FolderFullRun = Pick<BackupRun, "what" | "started_at"> & { project?: Ref | null };
type FolderFullDestination = Pick<BackupDestination, "name" | "available_bytes" | "totalBytes">;

const runTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", hour: "2-digit", minute: "2-digit",
});

export function BackupFolderFull({ run, destination, onClose, onManageDestinations }: {
  run: FolderFullRun;
  destination: FolderFullDestination;
  onClose: () => void;
  onManageDestinations: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { usage, freeLabel } = backupCapacity(destination.totalBytes, destination.available_bytes);

  useLayoutEffect(() => {
    const drawer = dialog.current!;
    drawer.showModal();
    heading.current?.focus();
    return () => drawer.close();
  }, []);

  function dismiss(intent: () => void) {
    dialog.current?.close();
    intent();
  }

  return <ModalDialog ref={dialog} className="operations-drawer backup-folder-full" aria-labelledby={id}
    aria-describedby={`${id}-summary`} onCancel={event => { event.preventDefault(); dismiss(onClose); }}>
    <div className="operations-layout">
      <header className="operations-header">
        <div>
          <h2 id={id} ref={heading} tabIndex={-1}>Backup folder full</h2>
          <p id={`${id}-summary`}>Backup history</p>
        </div>
        <Button className="operations-close" aria-label="Close backup folder full" onClick={() => dismiss(onClose)}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="operations-body" role="region" aria-label="Backup failure details" tabIndex={0}>
        <dl className="operation-refusal-metadata">
          <div><dt>Run</dt><dd><strong>{run.what}{run.started_at && <>
            {" · "}<time dateTime={run.started_at}>{runTime.format(new Date(run.started_at))}</time>
          </>}</strong></dd></div>
          <div><dt>Project</dt><dd>{run.project?.name ?? "—"}</dd></div>
        </dl>
        <section className="backup-folder-capacity" aria-labelledby={`${id}-destination`}>
          <h3 id={`${id}-destination`}>{destination.name}</h3>
          <div className="backup-folder-space">
            <span>{usage ? `${usage.label} used` : "Usage unavailable"}</span>
            <span>{freeLabel ? `${freeLabel} free` : "Free space unavailable"}</span>
          </div>
          {usage && <div className="backup-folder-track" aria-hidden="true">
            <span style={{ width: `${usage.percent}%` }} />
          </div>}
        </section>
        <section aria-labelledby={`${id}-retry`} className="backup-folder-retry">
          <h3 id={`${id}-retry`}>Retry the backup</h3>
          <p>Free space or choose another destination. Then retry the backup.</p>
        </section>
      </div>
      <footer className="operations-footer">
        <Button onClick={() => dismiss(onClose)}>Close</Button>
        <Button variant="primary" onClick={() => dismiss(onManageDestinations)}>Manage destinations</Button>
      </footer>
    </div>
  </ModalDialog>;
}

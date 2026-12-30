// Explains the resource guard without initiating a project deletion.
"use client";

import * as AlertDialog from "../../../components/ui/alert-dialog.tsx";
import type { ReactElement } from "react";
import { Button } from "../../../components/ui/button.tsx";
import type { ProjectSummary } from "../../../data/contract.ts";
import "./still-in-use.css";

const resources = [["orbs", "Orbs"], ["volumes", "Volumes"], ["vpcs", "VPCs"], ["backups", "Backups"]] as const;

export function StillInUse({ counts, trigger }: { counts: ProjectSummary["counts"]; trigger: ReactElement }) {
  const rows = resources.flatMap(([key, label]) => {
    const total = counts[key]?.total;
    return typeof total === "number" ? [{ label, total }] : [];
  });
  const max = Math.max(0, ...rows.map(row => row.total));
  return <AlertDialog.Root>
    <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="confirm-overlay" />
      <AlertDialog.Content className="confirm-dialog still-in-use-dialog">
        <AlertDialog.Title className="confirm-dialog-title">Project still in use</AlertDialog.Title>
        {rows.length ? <ul className="still-in-use-counts" aria-label="Project resource counts">
          {rows.map(({ label, total }) => <li key={label}>
            <span>{label}</span><span>{total}</span>
            <span className="still-in-use-track" aria-hidden="true"><span style={{ width: `${max ? total / max * 100 : 0}%` }} /></span>
          </li>)}
        </ul> : <p>Project resource counts are unavailable.</p>}
        <div className="still-in-use-explanation">
          <strong>Resources block deletion</strong>
          <AlertDialog.Description>Delete or move the project resources first. Deleting a project requires an empty project.</AlertDialog.Description>
        </div>
        <div className="confirm-dialog-actions">
          <AlertDialog.Cancel asChild><Button>Close</Button></AlertDialog.Cancel>
          <AlertDialog.Action asChild><Button variant="primary">Back to project settings</Button></AlertDialog.Action>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}

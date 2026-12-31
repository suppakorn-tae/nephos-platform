// A80–A82 render the enrollment owner's draft and normalized lsblk report.
import { ChevronRight, Plus } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { ValidationMessage } from "../../../components/forms/validation-message";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../../components/ui/collapsible";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { Textarea } from "../../../components/ui/textarea";
import type { JoinTokenCreate } from "../../../data/contract";
import type { Enrollment } from "./use-node-enrollment";
import "./select-node-disks.css";

export type NodeDisk = {
  path: string;
  model?: string;
  sizeBytes: number;
  // The inventory owner supplies occupied, read-only and overlap reasons.
  unavailableReason?: string;
} & ({ kind: "disk" } | { kind: "partition"; partition?: number });

export type NodeDiskSelection = {
  draft: JoinTokenCreate & { node_name: string };
  inventory?: readonly NodeDisk[];
  report: string;
  canGenerate: boolean;
  importPending?: boolean;
  importError?: string;
  onNameChange?: (name: string) => void;
  onReportChange?: (report: string) => void;
  onImportInventory?: (report: string) => void;
  onDiskSelect?: (path: string, checked: boolean) => void;
  picker?: {
    checkedDeviceIds: readonly string[];
    onToggleDevice?: (deviceId: string, checked: boolean) => void;
    onDone: (paths: readonly string[]) => void;
  };
};

type Props = {
  selection: NodeDiskSelection;
  state: Extract<Enrollment, { kind: "edit" }>;
  denied: boolean;
  nameInput: RefObject<HTMLInputElement | null>;
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
  onGenerate: (draft: NodeDiskSelection["draft"]) => void;
  onClose: () => void;
};

const capacity = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const inventoryCommand = "lsblk --json --bytes --output NAME,PATH,MODEL,SIZE,TYPE,FSTYPE,MOUNTPOINTS,RO,PTTYPE";

function DiskDetails({ disk }: { disk: NodeDisk }) {
  const type = disk.kind === "disk" ? "Whole disk" : disk.partition == null ? "Partition" : `Partition ${disk.partition}`;
  return <span className="node-disk-details">
    <strong>{disk.model || "Unknown model"} · {capacity.format(disk.sizeBytes / 2 ** 30)} GiB · {type}</strong>
    <span>{disk.path}{disk.unavailableReason && ` · ${disk.unavailableReason}`}</span>
  </span>;
}

function PickerDiskDetails({ disk }: { disk: NodeDisk }) {
  return <>
    <span className={disk.kind === "partition" ? "node-picker-partition" : undefined}>
      {disk.kind === "disk" ? <strong>{disk.model || "Unknown model"}</strong>
        : disk.partition == null ? "Partition" : `Partition ${disk.partition}`}
      <code>{disk.path}</code>
    </span>
    <span className="node-picker-capacity">{capacity.format(disk.sizeBytes / 2 ** 30)} GiB</span>
  </>;
}

export function SelectNodeDisks({ selection, state, denied, nameInput, pickerOpen, onPickerOpenChange, onGenerate, onClose }: Props) {
  const { draft, inventory, report, importPending, importError, onNameChange, onReportChange,
    onImportInventory, onDiskSelect, picker } = selection;
  const { pending, error, validation, requestId } = state;
  const locked = pending || importPending;
  const selected = draft.disk_device ? [draft.disk_device, ...(draft.additional_disk_devices ?? [])] : [];
  const canImport = !!(onImportInventory && onReportChange);
  const canPick = !!(inventory && (picker ? picker.onToggleDevice : onDiskSelect));
  const diskDescription = validation?.disks.length ? "node-disk-guidance node-disk-error" : "node-disk-guidance";
  const [importOpen, setImportOpen] = useState(false);
  const showPicker = pickerOpen && canPick;
  const showInventory = showPicker && !!picker;
  const reportInput = useRef<HTMLTextAreaElement>(null);
  const addDisk = useRef<HTMLButtonElement>(null);
  const pickerTitle = useRef<HTMLHeadingElement>(null);
  const restorePickerFocus = useRef(false);

  useLayoutEffect(() => {
    if (validation?.name.length) nameInput.current?.focus();
    else if (validation?.disks.length) (pickerTitle.current ?? addDisk.current)?.focus();
  }, [validation, nameInput]);
  useLayoutEffect(() => {
    if (showPicker) pickerTitle.current?.focus();
    else if (restorePickerFocus.current) {
      restorePickerFocus.current = false;
      addDisk.current?.focus();
    }
  }, [showPicker]);
  useLayoutEffect(() => { if (importOpen) reportInput.current?.focus(); }, [importOpen]);
  useLayoutEffect(() => { if (importError) reportInput.current?.focus(); }, [importError]);

  const generateDisabled = denied || locked || showInventory || !selection.canGenerate;
  const inventoryPaths = new Set(inventory?.map(disk => disk.path));
  // Device paths are the inventory IDs. Retain the owner's pool order.
  const checkedPaths = picker
    ? [...new Set(picker.checkedDeviceIds)].filter(path => inventoryPaths.has(path))
    : selected;
  const hasUnavailableSelection = showInventory && inventory?.some(disk =>
    disk.unavailableReason && checkedPaths.includes(disk.path));
  const diskCount = inventory?.filter(disk => disk.kind === "disk").length ?? 0;
  return <div className="edit-user-form">
    <div className="edit-user-body add-node-body node-disk-body">
      {error && <Alert tone="error">{error}{requestId && ` Request ID ${requestId}.`}</Alert>}
      <FormField id="add-node-host" label="Name" messages={validation?.name}>
        {control => <Input {...control} ref={nameInput} autoComplete="off" spellCheck={false}
          readOnly={locked || !onNameChange} value={draft.node_name}
          onChange={event => onNameChange?.(event.target.value)} />}
      </FormField>
      <section aria-labelledby="node-disk-title">
        <div className="node-disk-heading">
          <h3 id="node-disk-title" ref={pickerTitle} tabIndex={-1}
            aria-describedby={validation?.disks.length ? "node-disk-error" : undefined}>{showPicker ? "Choose disks and partitions"
            : selected.length ? "Selected devices" : "Detect on the new node"}</h3>
          {!showPicker && (canPick || canImport) && <Button ref={addDisk} disabled={locked}
            aria-describedby={diskDescription} onClick={() => {
              if (canPick) onPickerOpenChange(true);
              else if (importOpen) reportInput.current?.focus();
              else setImportOpen(true);
            }}><Plus aria-hidden="true" size={16} />Add disk or partition</Button>}
        </div>
        <p id="node-disk-guidance">{showInventory ? `Example inventory · ${diskCount} ${diskCount === 1 ? "disk" : "disks"}`
          : selected.length
          ? "Strata initializes the selected devices without further confirmation."
          : "Choose and confirm in the terminal, or specify disks here for automation."}</p>
        <ValidationMessage id="node-disk-error" messages={validation?.disks ?? []} />
        {showPicker ? <>
          {inventory?.length ? <ul className={showInventory ? "node-disk-list node-picker-list" : "node-disk-list"}>
            {inventory.map(disk => {
              const checked = checkedPaths.includes(disk.path);
              const unavailable = !!disk.unavailableReason && !checked;
              return <li key={disk.path}>
                {showInventory && unavailable ? <div className="node-picker-row">
                  <PickerDiskDetails disk={disk} />
                  <span className="node-picker-reason">{disk.unavailableReason}</span>
                </div> : <Label className={showInventory ? "node-picker-row" : "node-disk-choice"}>
                  {showInventory && <PickerDiskDetails disk={disk} />}
                  <Checkbox checked={checked} disabled={locked || unavailable}
                    onCheckedChange={next => {
                      (picker ? picker.onToggleDevice : onDiskSelect)?.(disk.path, next === true);
                      if (showInventory && disk.unavailableReason) pickerTitle.current?.focus();
                    }} />
                  {showInventory
                    ? disk.unavailableReason && <span className="node-picker-reason">{disk.unavailableReason}</span>
                    : <DiskDetails disk={disk} />}
                </Label>}
              </li>;
            })}
          </ul> : <EmptyState message="No disks or partitions were reported." />}
          {hasUnavailableSelection && <p className="node-picker-review" id="node-picker-review" role="status">
            Uncheck unavailable devices to apply this selection.
          </p>}
          <Button className={showInventory ? "node-picker-done" : undefined} disabled={locked}
            aria-disabled={hasUnavailableSelection} aria-describedby={hasUnavailableSelection ? "node-picker-review" : undefined}
            onClick={() => {
              restorePickerFocus.current = true;
              onPickerOpenChange(false);
              picker?.onDone(checkedPaths);
            }}>Done ({checkedPaths.length} selected)</Button>
        </> : selected.length > 0 && <ol className="node-disk-list">{selected.map(path => {
          const disk = inventory?.find(item => item.path === path);
          return <li key={path}>{disk ? <DiskDetails disk={disk} /> : path}</li>;
        })}</ol>}
      </section>
      {!showPicker && canImport && <Collapsible open={importOpen} onOpenChange={setImportOpen}>
        <CollapsibleTrigger asChild>
          <Button className="node-disk-import-toggle" disabled={locked}>
            <ChevronRight aria-hidden="true" size={12} />Import device inventory for automation
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="node-disk-import">
          <p>Run this read-only command on the new node.</p>
          <pre><code>{inventoryCommand}</code></pre>
          <FormField id="node-disk-report" label="Paste JSON output" messages={importError ? [importError] : undefined}>
            {control => <Textarea {...control} ref={reportInput} rows={4} spellCheck={false} readOnly={locked}
              value={report} onChange={event => onReportChange(event.target.value)} />}
          </FormField>
          <Button pending={!!importPending} pendingLabel="Loading inventory…" disabled={pending}
            aria-disabled={!report.trim()} onClick={() => onImportInventory(report)}>Load inventory</Button>
        </CollapsibleContent>
      </Collapsible>}
      {!error && requestId && <p>Request ID {requestId}.</p>}
    </div>
    <footer className={showInventory ? "edit-user-footer node-picker-footer" : "edit-user-footer"}>
      <Button disabled={locked} onClick={onClose}>Cancel</Button>
      <Button variant="primary" pending={!!pending} pendingLabel="Generating…"
        aria-disabled={!!generateDisabled} onClick={() => onGenerate(draft)}>Generate join command</Button>
    </footer>
  </div>;
}

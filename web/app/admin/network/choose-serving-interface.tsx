"use client";

import { TriangleAlert, X } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import { Alert } from "../../../components/feedback/alert";
import { EmptyState, ErrorState, Skeleton } from "../../../components/feedback/read-state";
import { FormField } from "../../../components/forms/form-field";
import { Button } from "../../../components/ui/button";
import { ModalDialog } from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Select, SelectItem } from "../../../components/ui/select";
import type {
  ListNodeInterfacesInput, ListNodeInterfacesOutput, PoolBinding, Problem, UpdateIpPoolInput, UpdateIpPoolOutput,
} from "../../../data/contract";
import "../users/_edit-user/edit-user.css";
import "./choose-serving-interface.css";

type InventoryProblem = Pick<Problem, "title" | "detail" | "request_id">;

type Inventory =
  | { kind: "loading" }
  | { kind: "ready"; data: ListNodeInterfacesOutput }
  | { kind: "error" | "missing"; problem: InventoryProblem };

export type ChooseServingInterfaceProps = {
  node: ListNodeInterfacesInput["node"];
  nodeName: string;
  inventory: Inventory;
  selected?: PoolBinding;
  // The owner supplies this only when revalidation of the attempted update found a missing binding.
  missingBinding?: {
    update: UpdateIpPoolInput;
    poolName: UpdateIpPoolOutput["name"];
    problem?: Pick<Problem, "request_id">;
  };
  blockedRemoval?: string;
  onSelect?: (binding: PoolBinding) => void;
  onApply?: (binding: PoolBinding) => void;
  onRefresh?: (input: Pick<ListNodeInterfacesInput, "node">) => void;
  onClose: () => void;
};

export function ChooseServingInterface({
  node, nodeName, inventory, selected, missingBinding, blockedRemoval, onSelect, onApply, onRefresh, onClose,
}: ChooseServingInterfaceProps) {
  const id = useId();
  const drawer = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const unavailable = missingBinding?.update.bindings?.find(binding => binding.node_id === node);
  const showUnavailable = unavailable !== undefined;
  const loading = inventory.kind === "loading";
  const items = inventory.kind === "ready" ? inventory.data.items : [];
  const selectedName = selected?.node_id === node ? selected.interface : undefined;
  const current = items.find(item => item.name === selectedName);
  const stale = inventory.kind === "ready" && selectedName !== undefined && !current;
  const problem = inventory.kind === "error" || inventory.kind === "missing" ? inventory.problem : undefined;
  const refresh = onRefresh && <Button onClick={() => {
    title.current?.focus();
    onRefresh({ node });
  }}>Refresh interfaces</Button>;

  useLayoutEffect(() => {
    const dialog = drawer.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useLayoutEffect(() => {
    (picker.current?.disabled === false ? picker.current : title.current)?.focus();
  }, [showUnavailable]);

  function readOnlyField(key: string, label: string, value: string, placeholder = false) {
    return <FormField id={`${id}-${key}`} label={label}>
      {control => placeholder ? <Skeleton layout="shape" className="serving-interface-placeholder" /> :
        <Input {...control} value={value} readOnly tabIndex={-1} />}
    </FormField>;
  }

  return <ModalDialog ref={drawer} className="edit-user-drawer serving-interface-drawer"
    data-interface-unavailable={showUnavailable ? "" : undefined}
    aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="edit-user-header">
      <div>
        <h2 id={`${id}-title`} ref={title} tabIndex={-1}>
          {showUnavailable ? "Interface unavailable" : "Choose serving interface"}
        </h2>
        <p id={`${id}-subtitle`}>{showUnavailable ? "Network settings" : "Administration / Apply selection"}</p>
      </div>
      <Button aria-label="Close" onClick={onClose}><X size={14} aria-hidden="true" /></Button>
    </header>
    {missingBinding && unavailable ? <>
      <div className="edit-user-body">
        <dl className="interface-unavailable-details">
          <dt>Pool</dt><dd><strong>{missingBinding.poolName}</strong></dd>
          <dt>Node</dt><dd>{nodeName}</dd>
          <dt>Interface</dt><dd>{unavailable.interface}</dd>
          <dt>Status</dt><dd>Missing from Strata inventory</dd>
        </dl>
        <div className="interface-unavailable-feedback">
          <TriangleAlert size={14} aria-hidden="true" />
          <ErrorState title="Interface missing from inventory"
            instruction={onRefresh
              ? `Return to the interface picker, refresh the list and select an interface from ${nodeName}.`
              : "Close this drawer to return to the pool editor."}
            requestId={missingBinding.problem?.request_id} />
        </div>
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Close</Button>
        {onRefresh && <Button variant="primary" onClick={() => onRefresh({ node })}>Choose another interface</Button>}
      </footer>
    </> : <form className="edit-user-form" onSubmit={event => {
      event.preventDefault();
      if (current) onApply?.({ node_id: node, interface: current.name });
    }}>
      <div className="edit-user-body">
        <div className="serving-interface-fields">
          {readOnlyField("node", "Node", nodeName)}
          <FormField id={`${id}-interface`} label="Interface">
            {control => loading ? <Skeleton layout="shape" className="serving-interface-placeholder" /> :
              <Select {...control} ref={picker} value={current?.name ?? ""}
                disabled={!onSelect || items.length === 0}
                onValueChange={name => {
                  if (items.some(item => item.name === name)) onSelect?.({ node_id: node, interface: name });
                }}>
                <SelectItem value="" disabled>Choose an interface</SelectItem>
                {items.map(item => <SelectItem key={item.name} value={item.name}>
                  {item.name}{item.vlan_id === undefined ? "" : ` · VLAN ${item.vlan_id}`}
                </SelectItem>)}
              </Select>}
          </FormField>
          {readOnlyField("link", "Link", current ? (current.link_up ? "Up" : "Down") : "Unavailable", loading)}
          {readOnlyField("inventory", "Inventory", "Strata")}
        </div>
        <div className="serving-interface-feedback">
          {loading && <Skeleton label="Loading serving interfaces…" layout="status" />}
          {problem && <ErrorState title={inventory.kind === "missing" ? "Serving interface unavailable" : "Couldn’t load interfaces"}
            instruction={problem.detail || problem.title} requestId={problem.request_id} action={refresh} />}
          {stale && <ErrorState title="Serving interface unavailable"
            instruction={items.length ? "Choose another interface from the reported inventory." :
              "Strata reported no interfaces for this node."} action={items.length === 0 && refresh} />}
          {inventory.kind === "ready" && items.length === 0 && !stale &&
            <EmptyState message="Strata reported no interfaces for this node." action={refresh} />}
          {inventory.kind === "ready" && items.length > 0 && !stale &&
            <p>Confirm the interface reaches the pool LAN. Only reported VLAN tags appear.</p>}
        </div>
        {blockedRemoval && <Alert tone="warning"><strong>Removal blocked</strong><p>{blockedRemoval}</p></Alert>}
      </div>
      <footer className="edit-user-footer">
        <Button onClick={onClose}>Cancel</Button>
        {onApply && <Button type="submit" variant="primary" aria-disabled={!current}>Apply selection</Button>}
      </footer>
    </form>}
  </ModalDialog>;
}

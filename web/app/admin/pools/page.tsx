"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../../../components/ui/button";
import type { StoragePool } from "../../../data/contract";
import type { PoolCommands } from "./pool-actions";
import { PoolsView } from "./pools-view";
import { useStoragePools } from "./use-storage-pools";

export default function StoragePoolsPage() {
  const owner = useStoragePools();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const [selected, setSelected] = useState<StoragePool>();

  function commandsFor(pool: StoragePool): PoolCommands {
    if (owner.read.kind !== "ready") return {};
    return {
      refresh: owner.refresh,
      nodes: () => router.push("/admin/nodes/"),
      // A46 owns the editor and the explicit updateStoragePool submission.
      edit: pool.etag ? (selectedPool, trigger) => {
        entry.current = trigger;
        setSelected(selectedPool);
        dialog.current?.showModal();
      } : undefined,
    };
  }

  return <PoolsView owner={owner} commandsFor={commandsFor}>
    <dialog ref={dialog} className="pool-command-dialog" aria-labelledby="pool-command-heading"
      onClose={() => {
        setSelected(undefined);
        entry.current?.focus();
      }}>
      <h2 id="pool-command-heading">Pool limits unavailable</h2>
      <p>{selected?.name} · {selected?.node.name}</p>
      <p>The pool limits editor is unavailable.</p>
      <form method="dialog"><Button type="submit">Close</Button></form>
    </dialog>
  </PoolsView>;
}

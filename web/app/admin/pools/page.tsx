// Connects A8 pool commands to the A46 limits editor and its owner.
"use client";

import { useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { StoragePool } from "../../../data/contract";
import type { PoolCommands } from "./pool-actions";
import { PoolLimits } from "./pool-limits";
import { PoolsView } from "./pools-view";
import { usePoolLimits } from "./use-pool-limits";
import { useStoragePools } from "./use-storage-pools";

export default function StoragePoolsPage() {
  const owner = useStoragePools();
  const router = useRouter();
  const entry = useRef<HTMLButtonElement>(null);
  const limits = usePoolLimits(owner.refresh, owner.refreshForReview, owner.replace);
  const { editor } = limits;

  useLayoutEffect(() => {
    if (!editor && entry.current) {
      entry.current.focus();
      entry.current = null;
    }
  }, [editor]);

  function commandsFor(pool: StoragePool): PoolCommands {
    if (owner.read.kind !== "ready") return {};
    return {
      refresh: owner.refresh,
      nodes: () => router.push("/admin/nodes/"),
      edit: pool.etag ? (selectedPool, trigger) => {
        entry.current = trigger;
        limits.open(selectedPool);
      } : undefined,
    };
  }

  return <PoolsView owner={owner} commandsFor={commandsFor}>
    {editor && <PoolLimits {...editor} ratio={limits.ratio} messages={limits.messages}
      loading={limits.loading} pending={limits.pending} canSave={limits.canSave}
      onEdit={limits.edit} onSubmit={limits.submit} onClose={limits.close}
      onRetryDefaults={!editor.defaults && editor.notice ? limits.retryDefaults : undefined}
      onRefresh={editor.refreshRequired ? limits.retryRefresh : undefined} />}
  </PoolsView>;
}

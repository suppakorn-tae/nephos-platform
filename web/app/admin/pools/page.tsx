// Connects the A8 pool commands, A46 editor and A47 review to the feature owner.
"use client";

import { useLayoutEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { StoragePool } from "../../../data/contract";
import { InvalidPoolLimits } from "./invalid-pool-limits";
import type { PoolCommands } from "./pool-actions";
import { PoolLimits } from "./pool-limits";
import { PoolsView } from "./pools-view";
import { usePoolLimits } from "./use-pool-limits";
import { useStoragePools } from "./use-storage-pools";

export default function StoragePoolsPage() {
  const owner = useStoragePools();
  const router = useRouter();
  const entry = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const limits = usePoolLimits(owner.refresh, owner.refreshForReview, owner.replace);
  const { editor } = limits;

  useLayoutEffect(() => {
    if (!editor && entry.current) {
      (entry.current.isConnected ? entry.current : heading.current)?.focus();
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

  return <PoolsView read={owner.read} rows={owner.rows} filters={owner.filters} cursor={owner.cursor}
    defaultsHref={owner.read.kind === "ready" ? "/admin/placement/" : undefined}
    headingRef={heading} commandsFor={commandsFor}
    onFilter={owner.setFilter} onNode={owner.setNode} onRefresh={owner.refresh}
    onResize={owner.resize} onPrevious={owner.previous} onNext={owner.next}>
    {editor?.failure ? <InvalidPoolLimits failure={editor.failure}
      warning={limits.effective?.warn_pct} block={limits.effective?.block_pct}
      savedWarning={editor.pool.warn_pct ?? editor.pool.effective_warn_pct}
      savedBlock={editor.pool.block_pct ?? editor.pool.effective_block_pct}
      requestId={editor.failure.kind === "order" ? undefined : editor.requestId}
      onClose={limits.close} onEdit={editor.refused ? undefined : limits.returnToDraft} />
      : editor && <PoolLimits {...editor} ratio={limits.effective?.disk_overcommit} messages={limits.messages}
      loading={limits.loading} pending={limits.pending} canSave={limits.canSave}
      onEdit={limits.edit} onSubmit={limits.submit} onClose={limits.close}
      onRetryDefaults={!editor.defaults && editor.notice ? limits.retryDefaults : undefined}
      onRefresh={editor.refreshRequired ? limits.retryRefresh : undefined} onReviewInvalid={limits.reviewInvalid} />}
  </PoolsView>;
}

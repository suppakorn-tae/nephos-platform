import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { NodesView } from "../../app/admin/nodes/nodes-view";
import type { RemoveNodeFailure } from "../../app/admin/nodes/remove-node";
import { useNodes } from "../../app/admin/nodes/use-nodes";
import { AppShell } from "../../components/app-shell";
import { createSubmitGuard } from "../../components/forms/submit-guard";
import { NavRail } from "../../components/nav-rail";
import type { RemoveNodeInput } from "../../data/contract";
import { downInput } from "./node-down-data";

type Failure = Omit<RemoveNodeFailure, "onRetry">;
declare global {
  interface Window {
    observeRemoveNode: (intent: RemoveNodeInput, action: "confirm" | "retry") => Promise<{
      failure?: Failure;
      canRemove?: boolean;
    } | undefined>;
  }
}

function Fixture() {
  const params = new URLSearchParams(location.search);
  const alternate = params.has("alternate");
  const owner = useNodes();
  const [review, setReview] = useState<string>();
  const [canRemove, setCanRemove] = useState(!params.has("viewer"));
  const [failure, setFailure] = useState<Failure>();
  const [pending, setPending] = useState(false);
  const [submit] = useState(() => createSubmitGuard(setPending));

  function request(intent: RemoveNodeInput, action: "confirm" | "retry") {
    void submit(async () => {
      const result = await window.observeRemoveNode(intent, action);
      if (result?.canRemove !== undefined) setCanRemove(result.canRemove);
      setFailure(result?.failure);
      if (!result?.failure && action === "confirm") setReview(undefined);
    });
  }

  return <AppShell menuPlacement="rail" project="Administration"
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/nodes/", "admin")}
      onActivate={(_item, event) => event.preventDefault()} />}>
    <NodesView owner={owner} overviewFor={node => ({
      ...downInput, canRemove,
      onRemove: setReview,
      onRange: () => {}, onAutoRefresh: () => {}, onRefresh: () => {}, onTab: () => {}, onExpand: () => {},
      removal: node.id === review ? {
        clusterName: alternate ? "archive-lab" : "homelab", orbCount: alternate ? 1 : 7,
        pending,
        failure: failure && { ...failure, onRetry: intent => request(intent, "retry") },
        onConfirm: intent => request(intent, "confirm"),
        onCancel: () => { setReview(undefined); setFailure(undefined); },
      } : undefined,
    })} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);

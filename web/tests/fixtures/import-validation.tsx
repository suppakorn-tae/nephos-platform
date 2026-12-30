// Mounts the real Images entry with an injected createImage validation owner.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ImagesView } from "../../app/admin/images/images-view";
import type { ImportDraft, ImportImageProps } from "../../app/admin/images/import-image";
import { useImages } from "../../app/admin/images/use-images";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";

type Observation = Pick<ImportImageProps, "draft" | "destinations" | "fieldErrors" | "permitted" | "valid">;

declare global {
  interface Window {
    observeImageImport: (observation: Observation) => void;
    recordImageImport: (draft: ImportDraft) => void;
  }
}

function ImportValidationFixture({ initial }: { initial: Observation }) {
  const owner = useImages();
  const [observation, setObservation] = useState(initial);

  window.observeImageImport = setObservation;
  return <AppShell menuPlacement="rail" menu={<NavRail label="Administration navigation"
    items={frameRailItems("/admin/images/", "admin")} onActivate={() => {}} />}>
    <ImagesView owner={owner} urlImport={{
      ...observation,
      pending: false,
      onOpen: () => setObservation(initial),
      onClose: () => setObservation(current => ({ ...initial, permitted: current.permitted })),
      onDraftChange: draft => setObservation(current => ({
        ...current,
        draft,
        valid: /^https?:\/\//.test(draft.source_url) && !!draft.name.trim(),
        fieldErrors: Object.fromEntries(Object.entries(current.fieldErrors ?? {}).filter(([field]) =>
          draft[field as keyof ImportDraft] === current.draft[field as keyof ImportDraft])),
      })),
      onImport: () => window.recordImageImport(observation.draft),
    }} />
  </AppShell>;
}

export function mountImportValidation(initial: Observation) {
  createRoot(document.getElementById("fixture")!).render(<ImportValidationFixture initial={initial} />);
}

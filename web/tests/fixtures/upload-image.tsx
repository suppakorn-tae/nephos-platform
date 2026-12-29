// Supplies synthetic A29 owner state and records the handoff to import.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { frameRailItems } from "../../app/_chrome/app-frame";
import { ImagesView } from "../../app/admin/images/images-view";
import type { UploadDraft, UploadImageProps } from "../../app/admin/images/upload-image";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import type { CatalogRelease, ImageDestination } from "../../data/contract";

type Submit = Parameters<UploadImageProps["onUpload"]>;
declare global {
  interface Window {
    submitImage: (metadata: Submit[0], file: { name: string; size: number }) => Promise<string | null>;
  }
}

const id = (value: number) => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(value).padStart(2, "0")}`;
const releaseRows = [
  ["ubuntu", "24.04 LTS", 612], ["ubuntu", "22.04 LTS", 598], ["debian", "13", 402],
  ["rocky", "10", 540], ["alpine", "3.22", 58], ["fedora", "43", 470], ["almalinux", "9", 515],
] as const;
const releases: CatalogRelease[] = releaseRows.map(([family, version, mib], index) => ({
  id: id(index + 1), family, version, size_bytes: mib * 1048576,
  architecture: "x86_64", cloud_init: true, sha256: "a".repeat(64), refreshed_at: "2026-12-26T12:00:00Z",
  source_url: "https://example.invalid/image", image_id: null, enabled: false, state: null, retired: false,
}));

const params = new URLSearchParams(window.location.search);
const alternate = params.has("alternate");
const destinations: ImageDestination[] = alternate ? [
  { location: "nas", node: null, available: true, recommended: true, free_bytes: 82 * 1073741824 },
  { location: "node", node: { id: id(20), name: "cedar" }, available: false, recommended: false, reason: "Offline" },
] : [
  { location: "node", node: { id: id(21), name: "forge-1" }, available: true, recommended: true, free_bytes: 318 * 1073741824 },
];
const initial: UploadDraft = { name: "", family: "", version: "", default_user: "", file: null,
  destination: alternate ? "nas" : "auto" };

function Fixture() {
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState("");
  const [accepted, setAccepted] = useState(false);

  return <AppShell menuPlacement="rail" services={<span>Services</span>}
    project={<span>Administration</span>}
    menu={<NavRail label="Administration navigation" items={frameRailItems("/admin/images/", "admin")}
      onActivate={() => {}} />}>
    {accepted ? <main><p role="status">Import operation accepted</p></main> : <ImagesView owner={{
      releases, images: [], draft: {}, operations: {}, notice: {}, busy: {}, loading: false, error: "",
      deniedRead: false, deniedEnable: false, deniedRefresh: false,
      load: async () => [], refresh: async () => {}, enable: async () => null, toggle: async () => {},
    }} upload={{
      draft, pending, canCreateImage: true, canUploadImageFile: !params.has("denied"),
      listImageDestinations: { kind: "ready", result: { items: destinations, total_size: destinations.length } },
      nameErrors: nameError ? [nameError] : undefined,
      onDraftChange: next => {
        if (next.name !== draft.name) setNameError("");
        setDraft(next);
      },
      onOpen: () => { setDraft(initial); setNameError(""); },
      onClose: () => setDraft(initial),
      onUpload: (metadata, file) => {
        setPending(true);
        setNameError("");
        void window.submitImage(metadata, { name: file.name, size: file.size }).then(rejection => {
          setPending(false);
          if (rejection) setNameError(rejection);
          else setAccepted(true);
        });
      },
    }} />}
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);

import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../components/ui/button";
import { createClient } from "../../../data/client";
import type { CatalogRelease, ImageDestination } from "../../../data/contract";
import "./enable-image.css";

export const names: Record<string, string> = { ubuntu: "Ubuntu Server", debian: "Debian", rocky: "Rocky Linux", almalinux: "AlmaLinux", fedora: "Fedora Cloud", alpine: "Alpine Linux" };
export const formatSpace = (bytes?: number) => bytes == null ? "Free space unavailable" : `${Number((bytes / (bytes >= 1073741824 ? 1073741824 : 1048576)).toFixed(1))} ${bytes >= 1073741824 ? "GiB" : "MiB"} free`;
export const destinationNodeId = (destination?: ImageDestination) => destination?.location === "node" ? destination.node?.id : undefined;
const api = createClient();
export function EnableImage({ release, enable, denied, onClose }: { release: CatalogRelease; denied: boolean; enable: (release: string, nodeId?: string) => Promise<string | null>; onClose: () => void }) {
  const [destinations, setDestinations] = useState<ImageDestination[]>();
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const items: ImageDestination[] = []; let token: string | undefined;
        do { const page = await api.listImageDestinations({ page_size: 100, page_token: token }, controller.signal); items.push(...page.items); token = page.next_page_token || undefined; } while (token);
        if (!controller.signal.aborted) {
          setDestinations(items);
          const preferred = items.findIndex(d => d.available && d.location === "nas");
          if (preferred >= 0) setSelected(String(preferred));
          else if (items.some(d => d.available && (d.location === "nas" || !!d.node?.id))) setSelected("auto");
        }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load destinations."); }
    })();
    return () => controller.abort();
  }, []);
  const choice = selected === "" || selected === "auto" ? undefined : destinations?.[Number(selected)];
  const canEnable = selected === "auto" || !!choice;
  return <AlertDialog.Root open onOpenChange={open => { if (!open && !submitting.current) onClose(); }}>
    <AlertDialog.Portal><AlertDialog.Overlay className="enable-image-overlay" />
      <AlertDialog.Content className="enable-image-dialog" onEscapeKeyDown={e => { if (submitting.current) e.preventDefault(); }} onCloseAutoFocus={e => e.preventDefault()}>
        <header><AlertDialog.Title>Enable {names[release.family]} {release.version}</AlertDialog.Title><AlertDialog.Description>Only this version will be downloaded.</AlertDialog.Description></header>
        <div className="enable-image-body">
          <dl className="enable-image-facts"><dt>Source</dt><dd>{names[release.family]}</dd><dt>Version</dt><dd>{release.version}</dd><dt>Architecture</dt><dd>{release.architecture}</dd><dt>Download size</dt><dd>{formatSpace(release.size_bytes).replace(" free", "")}</dd><dt>Cloud-init</dt><dd>{release.cloud_init ? "Supported" : "Not supported"}</dd></dl>
          <section className="enable-image-storage"><h2>Image storage</h2>
            {!destinations && !error && <p role="status">Loading destinations…</p>}
            {destinations && <fieldset><legend>Store the original on</legend>
              {!destinations.some(d => d.location === "nas" && d.available) && destinations.some(d => d.available && (d.location === "nas" || !!d.node?.id)) && <label className="enable-image-option"><input type="radio" name="destination" checked={selected === "auto"} onChange={() => setSelected("auto")} /><span><strong>Automatic placement</strong></span></label>}
              {destinations.map((d, i) => <label className="enable-image-option" key={`${d.location}-${d.node?.id ?? i}`}><input type="radio" name="destination" value={i} checked={selected === String(i)} disabled={!d.available || (d.location === "node" && !d.node?.id)} onChange={() => setSelected(String(i))} /><span><strong>{d.location === "nas" ? "Shared image library" : d.node?.name || "Node unavailable"}</strong>{d.recommended && " · Recommended"}<small>{formatSpace(d.free_bytes)}{!d.available && ` · ${d.reason || "Unavailable"}`}</small></span></label>)}
              {!destinations.length && <p>No image destinations are available.</p>}
            </fieldset>}
            {choice?.location === "nas" && <><p>Automatic placement uses the configured NAS.</p><p>Nodes cache a local copy when an Orb needs this version.</p></>}
          </section>
          <aside><strong>Before the image becomes available</strong><p>Strata verifies the size and SHA-256 checksum. Other nodes fetch a copy when an Orb needs it.</p></aside>
          {error && <p role="alert" className="enable-image-error">{error}</p>}
        </div>
        <footer><AlertDialog.Cancel asChild><Button disabled={pending}>Cancel</Button></AlertDialog.Cancel>{!denied && <Button variant="primary" disabled={!canEnable || pending} pending={pending} onClick={() => {
          if (submitting.current || !canEnable) return;
          submitting.current = true; setPending(true); setError("");
          void enable(release.id, destinationNodeId(choice)).then(result => { if (result) { setError(result); submitting.current = false; setPending(false); } else onClose(); });
        }}>Enable</Button>}</footer>
      </AlertDialog.Content></AlertDialog.Portal>
  </AlertDialog.Root>;
}

// Supplies synthetic scopes and owner transitions for the N6 and N21 tests.
import { useLayoutEffect, useRef, useState } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import { SecurityGroupActions, type SecurityGroupRow } from "../../app/project/security-groups/security-group-actions";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { Button } from "../../components/ui/button";

const ref = (name: string, id = name) => ({ id, name });
const network = ref("default", "vpc-1");
const lab = ref("research-net", "vpc-2");

export const reference = {
  project: ref("ml", "project-1"),
  groups: [
    { ...ref("default", "group-1"), vpc: network, rules: [], outboundAllOpen: true,
      members: ["dev-1", "train-3", "db-1", "web-1"].map(name => ref(name)), preset: null },
    { ...ref("ssh", "group-2"), vpc: network, rules: [{ id: "rule-1", direction: "ingress" }], outboundAllOpen: true,
      members: ["dev-1", "train-3"].map(name => ref(name)), preset: ref("ssh") },
    { ...ref("web", "group-3"), vpc: network, rules: [2, 3, 4].map(i => ({ id: `rule-${i}`, direction: "ingress" })),
      outboundAllOpen: true, members: ["web-1", "dev-1"].map(name => ref(name)), preset: ref("web") },
    { ...ref("db-internal", "group-4"), vpc: network, rules: [{ id: "rule-5", direction: "ingress" }],
      outboundAllOpen: true, members: [ref("db-1")], preset: null },
  ] satisfies SecurityGroupRow[],
};

export const alternate = {
  project: ref("field-station", "project-2"),
  groups: [
    { ...ref("telemetry-from-the-remote-field-station", "group-5"), vpc: lab, members: [ref("weather-orb")],
      rules: [{ id: "rule-6", direction: "egress" }], outboundAllOpen: false, preset: ref("metrics") },
    { ...ref("restricted", "group-6"), vpc: ref("archive"), rules: [], outboundAllOpen: false },
  ] satisfies SecurityGroupRow[],
};

declare global {
  var n21Actions: [command: string, id?: string][];
}

const rail = [
  { id: "vpcs", label: "VPCs", href: "#vpcs", glyph: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" },
  { id: "groups", label: "Security groups", href: "#security-groups", glyph: "M12 22s7-3 7-10V6l-7-3-7 3v6c0 7 7 10 7 10Zm-3-10 2 2 4-4" },
].map(({ glyph, ...item }) => ({
  ...item, group: "VPC",
  icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d={glyph} />
  </svg>,
}));

export function SecurityGroupActionsFixture() {
  const params = new URLSearchParams(location.search);
  const viewer = params.has("viewer");
  const data = viewer ? alternate : reference;
  const [active, setActive] = useState(false);
  const [listStatus, setListStatus] = useState(params.get("list"));
  const [review, setReview] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (active) heading.current?.focus();
  }, [active]);

  useLayoutEffect(() => {
    if (review) dialog.current?.showModal();
  }, [review]);

  const record = (command: string) => (id?: string) => globalThis.n21Actions.push(id === undefined ? [command] : [command, id]);
  const groups = data.groups.map(group => ({
    ...group,
    commands: {
      details: record("details"),
      ...(!viewer && { rename: record("rename"), addRule: record("addRule") }),
      ...(!viewer && group.id !== "group-1" && {
        reviewDelete: (id: string, trigger: HTMLButtonElement) => {
          record("reviewDelete")(id);
          returnFocus.current = trigger;
          setReview(group.name);
        },
      }),
    },
  }));

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="VPC navigation" items={rail.map(item => ({
      ...item, current: item.id === (active ? "groups" : "vpcs") ? "page" : undefined,
    }))} onActivate={(item, event) => {
      event.preventDefault();
      setActive(item.id === "groups");
    }} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{data.project.name}</span>}>
    {active ? <SecurityGroupActions project={data.project} groups={groups} headingRef={heading}
      listState={listStatus === "loading" ? { kind: "loading" } : listStatus === "error" ? {
        kind: "error",
        instruction: "Try loading the collection again.",
        requestId: "request-n6",
        onRetry: () => {
          record("retry")();
          setListStatus(null);
          heading.current?.focus();
        },
      } : params.has("n6") ? { kind: "ready" } : undefined}
      onBackToVpc={() => setActive(false)} onCreate={viewer ? undefined : () => record("create")()} />
      : <main className="route-shell"><h1>VPCs</h1></main>}
    {review && <dialog ref={dialog} aria-label="Review group deletion" onClose={() => {
      setReview(undefined);
      returnFocus.current?.focus();
    }}>
      <p>{review}</p>
      <form method="dialog"><Button type="submit">Cancel</Button></form>
    </dialog>}
  </AppShell>;
}

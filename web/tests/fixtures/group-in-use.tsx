import { Network, Shield } from "lucide-react";
import { useRef, useState } from "react";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import type { BlockedGroupDelete } from "../../app/project/security-groups/group-in-use";
import { SecurityGroupActions, type SecurityGroupRow } from "../../app/project/security-groups/security-group-actions";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { alternate, reference } from "./security-group-actions";

export const conflict = { status: 409, code: "RESOURCE_IN_USE" } satisfies BlockedGroupDelete["problem"];
export const referenceGroup = reference.groups[2];
export const alternateGroup = {
  ...alternate.groups[0],
  members: [{ id: "orb-9", name: "weather-collector-at-the-north-field-station" }],
} satisfies SecurityGroupRow;

const rail = [
  { id: "vpcs", label: "VPCs", href: "#vpcs", group: "VPC", icon: <Network size={16} /> },
  { id: "groups", label: "Security groups", href: "#groups", group: "VPC", icon: <Shield size={16} />, current: "page" },
] as const;

type Action = ["reviewDelete" | "close" | "details", string];

function record(action: Action) {
  const actions: Action[] = JSON.parse(sessionStorage.getItem("n25Actions") ?? "[]");
  sessionStorage.setItem("n25Actions", JSON.stringify([...actions, action]));
}

export function GroupInUseFixture() {
  const params = new URLSearchParams(location.search);
  const denied = params.has("denied");
  const viewer = params.has("viewer");
  const data = denied || viewer ? alternate : reference;
  const selected = denied || viewer ? alternateGroup : referenceGroup;
  const [blocked, setBlocked] = useState<BlockedGroupDelete>();
  const trigger = useRef<HTMLButtonElement>(null);

  function dismiss(action: Action[0], id: string) {
    record([action, id]);
    setBlocked(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  const groups = data.groups.map((row): SecurityGroupRow => {
    const group = row.id === selected.id ? selected : row;
    return {
      ...group,
      commands: {
        details: id => record(["details", id]),
        ...(!viewer && group.id === selected.id && {
          reviewDelete: (id, button) => {
            record(["reviewDelete", id]);
            trigger.current = button;
            setBlocked({
              group,
              problem: denied ? { ...conflict, request_id: "request-9" } : conflict,
              onClose: () => dismiss("close", id),
              onBackToDetails: denied ? undefined : groupId => dismiss("details", groupId),
            });
          },
        }),
      },
    };
  });

  return <AppShell menuPlacement="rail"
    menu={<NavRail label="VPC navigation" items={rail} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={() => {}} onActivate={() => {}} onToggleFavorite={() => {}} />}
    project={<span>{data.project.name}</span>}>
    <SecurityGroupActions project={data.project} groups={groups} blockedDelete={blocked} />
  </AppShell>;
}

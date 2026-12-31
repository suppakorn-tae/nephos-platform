// Supplies the collection with two synthetic N2 drafts and permission states.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ServicesMenu, serviceCatalogue } from "../../app/account/services-menu";
import type { VpcCreateDraft, VpcRangeSuggestion } from "../../app/project/vpcs/create-vpc";
import { VpcsView, type VpcsState } from "../../app/project/vpcs/vpcs-view";
import { AppShell } from "../../components/app-shell";
import { NavRail } from "../../components/nav-rail";
import { allColumns, datasets } from "./vpcs";

type Ready = Extract<VpcsState, { kind: "ready" }>;

const presets = {
  reference: {
    name: "vpc-20260731-1950", subnetName: "subnet-20260731-1950", nat: true,
    suggestion: { cidr: "10.30.0.0/16", first_subnet_cidr: "10.30.1.0/24",
      reason: "Free: no reserved range or visible VPC uses it." },
    another: { cidr: "10.40.0.0/16", first_subnet_cidr: "10.40.1.0/24" },
  },
  alternate: {
    name: "telemetry-network", subnetName: "collectors", nat: false,
    suggestion: { cidr: "172.23.16.0/20", first_subnet_cidr: "172.23.18.0/24",
      reason: "Available to the edge project." },
    another: { cidr: "172.23.32.0/20", first_subnet_cidr: "172.23.33.0/24" },
  },
};
const reservedRange = "100.64.10.0/24";
const idle = () => {};

function Fixture() {
  const params = new URLSearchParams(location.search);
  const variant = params.has("alternate") ? "alternate" : "reference";
  const viewer = params.has("viewer");
  const data = datasets[variant];
  const preset = presets[variant];
  const [showRail] = useState(() => !matchMedia("(max-width: 47.999rem)").matches);
  const [filters, setFilters] = useState<Ready["filters"]>({ query: "", status: "" });
  const [draft, setDraft] = useState<VpcCreateDraft>();
  const [suggestion, setSuggestion] = useState<VpcRangeSuggestion>(preset.suggestion);
  const [rangeError, setRangeError] = useState<string>();

  function open() {
    setRangeError(undefined);
    setSuggestion(preset.suggestion);
    setDraft({ name: preset.name, cidr: preset.suggestion.cidr,
      first_subnet: { name: preset.subnetName, cidr: preset.suggestion.first_subnet_cidr }, nat: preset.nat });
  }

  function suggestAnother() {
    setRangeError(undefined);
    setSuggestion(preset.another);
    setDraft(current => current && { ...current, cidr: preset.another.cidr,
      first_subnet: { ...current.first_subnet, cidr: preset.another.first_subnet_cidr } });
  }

  function create(value: VpcCreateDraft) {
    sessionStorage.setItem("n2-submission", JSON.stringify(value));
    if (value.cidr === reservedRange) {
      setRangeError("Reserved for Tailscale (100.64.0.0/10). Pick another range.");
      return;
    }
    setDraft(undefined);
  }

  const rows = data.rows.filter(row => row.name.includes(filters.query) || row.cidr.includes(filters.query));
  return <AppShell menuPlacement="rail" project={<span>{data.projectName}</span>}
    menu={showRail && <NavRail label="VPC navigation" items={[{
      id: "vpcs", label: "VPCs", group: "Networking", href: "/project/vpcs/", current: "page",
      icon: <span className="services-menu-icon" data-service="vpc" />,
    }]} onActivate={(_, event) => event.preventDefault()} />}
    services={<ServicesMenu catalogue={serviceCatalogue} recentIds={[]} favoriteIds={[]}
      onOpen={idle} onActivate={idle} onToggleFavorite={idle} />}>
    <VpcsView projectName={data.projectName} state={{
      kind: "ready", rows, filters, total: rows.length, sort: "ascending", visibleColumns: allColumns,
      onFiltersChange: setFilters, onRefresh: idle, onCreate: viewer ? undefined : open,
      onSortChange: idle, onColumnChange: idle, onPageSizeChange: idle,
      cursor: { number: 1, first: 1, last: rows.length, size: data.size, sizes: [data.size] },
      createVpc: draft && {
        draft, suggestion, rangeError,
        onDraftChange: next => {
          if (next.cidr !== draft.cidr) setRangeError(undefined);
          setDraft(next);
        },
        onSuggestAnother: suggestAnother,
        onSubmit: params.has("revoked") ? undefined : create,
        onClose: () => setDraft(undefined),
      },
    }} />
  </AppShell>;
}

createRoot(document.getElementById("fixture")!).render(<Fixture />);

// Renders A57 through A15 with controlled draft and action permission fixtures.
import { SizesView } from "../../app/admin/sizes/sizes-view";
import { alternateSize, sizes } from "./sizes";

export const fractionalDraft = { series: "c2", name: "slice", vcpu: ".125", ram_mib: "768" };
export const wholeDraft = { series: "edge3", name: "worker", vcpu: "4", ram_mib: "8192" };

export function AddSizeFixture({ admin, alternate, open = admin, notice = "", unexpected }: {
  admin: boolean;
  alternate?: boolean;
  open?: boolean;
  notice?: string;
  unexpected: () => never;
}) {
  const items = alternate ? [alternateSize] : sizes;
  return <SizesView owner={{
    page: { items, total_size: items.length },
    nav: { number: 1, size: 25 }, admin, loading: false, error: "",
    surface: open ? "create-size" : undefined, selected: undefined,
    draft: { millivcpu: "", ...(alternate ? wholeDraft : fractionalDraft) },
    fields: {}, pending: false, notice, canEditSize: false, reviewingEdit: false,
    removeBlockedReason: undefined, previousRemoval: undefined,
    open: unexpected, edit: unexpected, submit: unexpected, close: unexpected,
    refresh: unexpected, resize: unexpected, previous: unexpected, next: unexpected,
  }} />;
}

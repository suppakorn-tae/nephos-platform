const units = ["B", "KiB", "MiB", "GiB", "TiB"];
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

function storageUnit(bytes: number) {
  return Math.max(0, units.findLastIndex((_, index) => bytes >= 1024 ** index));
}

export function bytesLabel(bytes: number, unit = storageUnit(bytes)) {
  return `${number.format(bytes / 1024 ** unit)} ${units[unit]}`;
}

export function backupCapacity(total?: number, available?: number | null) {
  if (available == null || !Number.isFinite(available) || available < 0) return {};
  if (total == null || !Number.isFinite(total) || total <= 0 || total < available) {
    return { freeLabel: bytesLabel(available) };
  }
  const used = total - available;
  const unit = storageUnit(total);
  return {
    freeLabel: bytesLabel(available, unit),
    usage: {
      label: `${number.format(used / 1024 ** unit)} of ${bytesLabel(total, unit)}`,
      percent: 100 * used / total,
    },
  };
}

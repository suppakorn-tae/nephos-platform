import type { ImageDestination } from "../../../data/contract";

export function destinationValue(destination: ImageDestination) {
  return destination.location === "nas" ? "nas" : destination.node?.id;
}

export function automaticDestination(destinations: readonly ImageDestination[]) {
  const available = destinations.filter(destination => destination.available && destinationValue(destination));
  return available.find(destination => destination.location === "nas")
    ?? available.find(destination => destination.recommended)
    ?? available.reduce<ImageDestination | undefined>((best, candidate) =>
      !best || (candidate.free_bytes ?? -1) > (best.free_bytes ?? -1) ? candidate : best, undefined);
}

export function resolveDestination(destinations: readonly ImageDestination[], value: string) {
  return value === "auto" ? automaticDestination(destinations)
    : destinations.find(destination => destination.available && destinationValue(destination) === value);
}

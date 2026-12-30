// Synthetic owner observations for the A36 URL import validation state.
import { destinations } from "./enable-image.mjs";
import { alternateDraft, nas, referenceDraft } from "./import-image.mjs";

const ready = items => ({ kind: "ready", result: { items, total_size: items.length } });

export const referenceValidation = {
  draft: { ...referenceDraft, source_url: "images.example.org/lab.raw", name: "ubuntu-24.04" },
  destinations: ready(destinations),
  fieldErrors: {
    source_url: ["Enter a full URL including the scheme."],
    name: ["An image with this name already exists."],
  },
  permitted: true,
  valid: false,
};

export const alternateValidation = {
  draft: alternateDraft,
  destinations: ready([nas]),
  fieldErrors: { name: ["Choose a different name for the research image."] },
  permitted: true,
  valid: true,
};

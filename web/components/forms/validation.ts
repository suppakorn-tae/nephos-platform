// Routes API violations by exact JSON Pointer to the fields present in the form.
import { ApiError } from "../../data/client.ts";

export function mapProblem(error: unknown, fields: readonly string[], fallback: string) {
  const fieldErrors = new Map<string, string[]>();
  const formErrors: string[] = [];
  const violations = error instanceof ApiError ? error.violations : [];
  for (const { field, message } of violations) {
    if (!field || !fields.includes(field)) {
      formErrors.push(message);
      continue;
    }
    const messages = fieldErrors.get(field);
    if (messages) messages.push(message);
    else fieldErrors.set(field, [message]);
  }
  if (!violations.length) formErrors.push(fallback);
  return { fieldErrors, formErrors };
}

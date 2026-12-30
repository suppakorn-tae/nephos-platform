// Associates a feature-provided control with its label, hint and validation messages.
import { Label } from "../ui/label.tsx";
import type { ReactNode } from "react";
import { ValidationMessage } from "./validation-message.tsx";

type ControlProps = {
  id: string;
  className: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

type Props = {
  id: string;
  label: ReactNode;
  hint?: string;
  messages?: readonly string[];
  children: (control: ControlProps) => ReactNode;
};

export function FormField({ id, label, hint, messages = [], children }: Props) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = messages.length ? `${id}-error` : undefined;
  return (
    <div className="form-field">
      <Label className="form-field-label" htmlFor={id}>{label}</Label>
      {children({
        id,
        className: "form-field-control",
        "aria-invalid": errorId ? true : undefined,
        "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
      })}
      {hint && <p id={hintId} className="form-field-hint">{hint}</p>}
      <ValidationMessage id={errorId} messages={messages} />
    </div>
  );
}

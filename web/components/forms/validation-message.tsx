// Renders inline field errors or a single announcement for form-wide errors.
type Props = { id?: string; messages: readonly string[]; scope?: "field" | "form" };

export function ValidationMessage({ id, messages, scope = "field" }: Props) {
  if (!messages.length) return null;
  return (
    <div id={id} className="validation-message" role={scope === "form" ? "alert" : undefined}>
      {messages.length === 1 ? messages[0] : (
        <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
      )}
    </div>
  );
}

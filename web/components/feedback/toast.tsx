// Hosts accessible action notices once per dashboard and handles their lifetime.
"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "../ui/button.tsx";

type Notice = {
  tone: "success" | "error" | "warning" | "info";
  message: string;
  reason?: string;
  requestId?: string;
  recovery?: ReactNode;
};
type Toast = Notice & { id: number };
const ToastContext = createContext<{ show: (notice: Notice) => void; clear: () => void } | null>(null);

function ToastItem({ toast, dismiss }: { toast: Toast; dismiss: () => void }) {
  const remaining = useRef(6000);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (toast.tone !== "success" || hovered || focused) return;
    const start = performance.now();
    const timer = window.setTimeout(dismiss, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - start));
    };
  }, [dismiss, focused, hovered, toast.tone]);

  return <div className="toast" data-tone={toast.tone}
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div role={toast.tone === "error" ? "alert" : "status"}>
      <strong>{toast.message}</strong>
      {toast.reason && <p>{toast.reason}</p>}
      {toast.requestId && <p>Request ID <code>{toast.requestId}</code></p>}
    </div>
    {toast.recovery}
    <Button aria-label={`Dismiss notification: ${toast.message}`} onClick={dismiss}>Dismiss</Button>
  </div>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [controls] = useState(() => {
    let nextId = 0;
    return {
      show(notice: Notice) {
        const id = ++nextId;
        setToasts(current => [...current, { ...notice, id }]);
      },
      clear() { setToasts([]); },
    };
  });

  return <ToastContext.Provider value={controls}>
    <aside className="toasts" aria-label="Notifications">
      {toasts.map(toast => <ToastItem key={toast.id} toast={toast}
        dismiss={() => setToasts(current => current.filter(entry => entry.id !== toast.id))} />)}
    </aside>
    {children}
  </ToastContext.Provider>;
}

export function useToasts() {
  const controls = useContext(ToastContext);
  if (!controls) throw new Error("ToastProvider is missing");
  return controls;
}

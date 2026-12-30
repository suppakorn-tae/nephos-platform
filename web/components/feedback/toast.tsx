// Hosts accessible action notices once per dashboard and handles their lifetime.
"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Info, TriangleAlert, X } from "lucide-react";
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
const ToastViewport = createContext<HTMLElement | null>(null);

function ToastAnnouncement({ message, tone }: Pick<Notice, "message" | "tone">) {
  const [announced, setAnnounced] = useState<Pick<Notice, "message" | "tone">>();
  useEffect(() => {
    // Let the empty live regions reach the accessibility tree before filling them.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setAnnounced({ message, tone }));
    });
    return () => cancelAnimationFrame(frame);
  }, [message, tone]);

  // Clear the region on an outcome change so identical text can be announced again.
  const announcement = announced?.tone === tone && announced.message === message ? message : undefined;
  return <div className="visually-hidden">
    <div role="status" aria-atomic="true">{tone !== "error" && announcement}</div>
    <div role="alert" aria-atomic="true">{tone === "error" && announcement}</div>
  </div>;
}

function ToastItem({ toast, dismiss, expire = dismiss, details, className, compact }: {
  toast: Notice; dismiss: () => void; expire?: () => void; details?: ReactNode;
  className?: string; compact?: boolean;
}) {
  const remaining = useRef(6000);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (toast.tone !== "success" || hovered || focused) return;
    const start = performance.now();
    const timer = window.setTimeout(expire, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - start));
    };
  }, [expire, focused, hovered, toast.tone]);

  const Icon = toast.tone === "success" ? Check : toast.tone === "info" ? Info : TriangleAlert;
  return <div className={className ? `toast ${className}` : "toast standard-toast"} data-tone={toast.tone}
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    {!compact && <Icon size={15} aria-hidden="true" />}
    {compact && <ToastAnnouncement message={toast.message} tone={toast.tone} />}
    <div className={compact ? "toast-headline" : undefined}
      role={compact ? undefined : toast.tone === "error" ? "alert" : "status"} aria-atomic={compact ? undefined : true}>
      <strong>{toast.message}</strong>
      {toast.reason && <p>{toast.reason}</p>}
      {toast.requestId && <p>Request ID <code>{toast.requestId}</code></p>}
    </div>
    {details}
    {toast.recovery}
    <Button className="toast-dismiss" aria-label={`Dismiss notification: ${toast.message}`} onClick={dismiss}>
      {compact ? <span aria-hidden="true">×</span> : <X size={14} aria-hidden="true" />}
    </Button>
  </div>;
}

// Owner-controlled notices share the stack and its timer without snapshotting callbacks or progress.
export function ToastNotice(props: {
  toast: Notice; details?: ReactNode; className?: string; dismiss: () => void; expire: () => void;
}) {
  const viewport = useContext(ToastViewport);
  return viewport && createPortal(<ToastItem {...props} compact />, viewport);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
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
    <ToastViewport.Provider value={viewport}>{children}</ToastViewport.Provider>
    <aside ref={setViewport} className="toasts" aria-label="Notifications">
      {toasts.map(toast => <ToastItem key={toast.id} toast={toast}
        dismiss={() => setToasts(current => current.filter(entry => entry.id !== toast.id))} />)}
    </aside>
  </ToastContext.Provider>;
}

export function useToasts() {
  const controls = useContext(ToastContext);
  if (!controls) throw new Error("ToastProvider is missing");
  return controls;
}

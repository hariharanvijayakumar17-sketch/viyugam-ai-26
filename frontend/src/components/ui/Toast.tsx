import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

type ToastTone = "ok" | "warn" | "danger" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  leaving?: boolean;
}

interface ToastApi {
  show: (t: { tone?: ToastTone; title: string; description?: string; durationMs?: number }) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<ToastTone, typeof Info> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  danger: XCircle,
  info: Info,
};

const TONE_CLASS: Record<ToastTone, string> = {
  ok: "text-ok",
  warn: "text-warn",
  danger: "text-danger",
  info: "text-info",
};

/**
 * Lightweight, dependency-free toast stack. Errors are announced assertively,
 * everything else politely, so screen-reader users hear outcomes too.
 */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 170);
  }, []);

  const show = useCallback<ToastApi["show"]>(
    ({ tone = "info", title, description, durationMs }) => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-3), { id, tone, title, description }]);
      window.setTimeout(() => dismiss(id), durationMs ?? (tone === "danger" ? 7000 : 4000));
    },
    [dismiss]
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end">
        {items.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <div
              key={t.id}
              role={t.tone === "danger" ? "alert" : "status"}
              aria-live={t.tone === "danger" ? "assertive" : "polite"}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-white/[0.1] bg-surface2/95 p-3.5 shadow-pop backdrop-blur ${
                t.leaving ? "animate-toast-out" : "animate-toast-in"
              }`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${TONE_CLASS[t.tone]}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-ink0">{t.title}</div>
                {t.description && (
                  <div className="mt-0.5 break-words text-sm text-ink1">{t.description}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="btn btn-ghost btn-sm btn-icon -m-1 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

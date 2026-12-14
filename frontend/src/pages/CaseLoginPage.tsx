import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  GitBranch,
  Map,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { AuthSession } from "../types/forensic";
import { Banner, BrandMark, Spinner } from "../components/agent/primitives";

interface CaseLoginPageProps {
  onAuthenticated: (session: AuthSession) => void;
}

const HIGHLIGHTS = [
  {
    icon: ScanSearch,
    title: "Agentic 8-stage pipeline",
    body: "Ingest, detect, track, Re-ID, handoff, drift, GIS and dossier, with a reasoning trace at every step.",
  },
  {
    icon: Fingerprint,
    title: "Human-in-the-loop gate",
    body: "Leads under 0.90 fused confidence are held for your ruling. Nothing ships without an officer.",
  },
  {
    icon: GitBranch,
    title: "Hash-chained custody",
    body: "RFC 6962 Merkle roots and an append-only audit chain keep evidence court-ready.",
  },
  {
    icon: Map,
    title: "Offline GIS, IST timeline",
    body: "Local tiles only. DVR clock drift is calibrated against FASTag anchors without touching raw video.",
  },
];

type Backend = "checking" | "online" | "offline";

export const CaseLoginPage: React.FC<CaseLoginPageProps> = ({ onAuthenticated }) => {
  const [badgeId, setBadgeId] = useState("");
  const [password, setPassword] = useState("");
  const [firNumber, setFirNumber] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [backend, setBackend] = useState<Backend>("checking");

  useEffect(() => {
    forensicApi
      .getHealth()
      .then(() => setBackend("online"))
      .catch(() => setBackend("offline"));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const session = await forensicApi.login(badgeId.trim(), password, firNumber.trim() || undefined);
      forensicApi.setToken(session.access_token);
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Sign-in failed. Check your badge ID and passphrase, then try again."
      );
      setLoading(false);
    }
  };

  const onPasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) =>
    setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Story panel */}
      <section className="relative hidden overflow-hidden border-r border-white/[0.06] bg-rail lg:flex lg:flex-col">
        <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_30%_20%,black,transparent_70%)]" />
        <div
          className="animate-glow pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full opacity-60 blur-3xl"
          style={{ background: "radial-gradient(circle, rgb(139 92 246 / 0.28), transparent 65%)" }}
          aria-hidden="true"
        />

        <div className="relative flex flex-1 flex-col justify-between p-12 xl:p-16">
          <div className="animate-enter flex items-center gap-3">
            <BrandMark size={36} />
            <div className="leading-tight">
              <div className="text-base font-semibold tracking-tight">VIYUGAM AI</div>
              <div className="text-xs text-ink2">வியூகம் · Forensic investigation workstation</div>
            </div>
          </div>

          <div className="max-w-xl py-12">
            <div className="animate-enter badge badge-ok" style={{ "--i": 1 } as React.CSSProperties}>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Air-gapped · offline · zero cloud egress
            </div>
            <h2
              className="animate-enter text-balance mt-5 text-3xl font-semibold tracking-tight text-ink0"
              style={{ "--i": 2 } as React.CSSProperties}
            >
              An investigation agent that shows its work, and waits for your ruling.
            </h2>
            <p className="animate-enter mt-4 max-w-lg text-lg text-ink1" style={{ "--i": 3 } as React.CSSProperties}>
              Turn seized CCTV, ANPR and FASTag data into a court-ready, hash-chained trail. Every
              lead is traced, scored and held for an officer.
            </p>

            <ul className="mt-10 grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">
              {HIGHLIGHTS.map((h, i) => (
                <li key={h.title} className="animate-enter flex gap-3" style={{ "--i": i + 4 } as React.CSSProperties}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-surface">
                    <h.icon className="h-4 w-4 text-accentSoft" aria-hidden="true" />
                  </span>
                  <div>
                    <div className="text-sm font-medium text-ink0">{h.title}</div>
                    <p className="mt-0.5 text-sm text-ink2">{h.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="mono text-xs text-ink2">
            CCTV/DVR · ANPR · FASTag · Tamil → English · BSA 2023 s.63(4) · BNSS 2023 s.193(3)(i)
          </div>
        </div>
      </section>

      {/* Sign-in */}
      <section className="flex items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[400px]">
          <div className="animate-enter mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark size={36} />
            <div className="leading-tight">
              <div className="text-base font-semibold">VIYUGAM AI</div>
              <div className="text-xs text-ink2">Agentic forensic workstation · offline</div>
            </div>
          </div>

          <div className="animate-enter" style={{ "--i": 1 } as React.CSSProperties}>
            <h1 className="text-2xl font-semibold tracking-tight">Unlock workstation</h1>
            <p className="mt-1.5 text-sm text-ink1">
              Sign in with your badge. Your session token stays in memory and is cleared when you lock.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            noValidate
            className="animate-enter mt-8 space-y-5"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div>
              <label htmlFor="badge" className="label">
                Officer badge ID
              </label>
              <input
                id="badge"
                type="text"
                required
                autoFocus
                autoComplete="username"
                autoCapitalize="characters"
                spellCheck={false}
                value={badgeId}
                onChange={(e) => setBadgeId(e.target.value)}
                placeholder="TN-IO-1042"
                className="input mono"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
              />
            </div>

            <div>
              <label htmlFor="passphrase" className="label">
                Workstation passphrase
              </label>
              <div className="relative">
                <input
                  id="passphrase"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={onPasswordKey}
                  onKeyDown={onPasswordKey}
                  className="input pr-11"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={[error ? "login-error" : "", capsLock ? "caps-hint" : ""].join(" ").trim() || undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="btn btn-ghost btn-sm btn-icon absolute right-1 top-1/2 -translate-y-1/2"
                  aria-label={showPassword ? "Hide passphrase" : "Show passphrase"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {capsLock && (
                <p id="caps-hint" className="hint animate-fade text-warn">
                  Caps Lock is on.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="fir" className="label">
                FIR lock <span className="font-normal text-ink2">(optional for supervisors)</span>
              </label>
              <input
                id="fir"
                type="text"
                autoCapitalize="characters"
                spellCheck={false}
                value={firNumber}
                onChange={(e) => setFirNumber(e.target.value)}
                placeholder="FIR-2026-SYNTH-001"
                className="input mono"
                aria-describedby="fir-hint"
              />
              <p id="fir-hint" className="hint">
                Officers are scoped to the FIRs they are assigned to.
              </p>
            </div>

            {error && (
              <div id="login-error" className="animate-fade">
                <Banner tone="danger" role="alert" title="Couldn’t sign in">
                  {error}
                </Banner>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !badgeId.trim() || !password}
              className="btn btn-primary btn-lg group w-full"
            >
              {loading ? (
                <>
                  <Spinner className="h-4 w-4 text-white" />
                  Verifying credentials…
                </>
              ) : (
                <>
                  Unlock workstation
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-base ease-out group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </>
              )}
            </button>
          </form>

          <div
            className="animate-enter mt-8 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-5 text-xs text-ink2"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            <span className="flex items-center gap-2" role="status">
              <span
                className={`live-dot ${
                  backend === "online" ? "text-ok" : backend === "offline" ? "text-danger" : "text-ink3"
                }`}
                data-live={backend === "checking" ? "true" : "false"}
                aria-hidden="true"
              />
              {backend === "online"
                ? "Local engine online"
                : backend === "offline"
                ? "Local engine unreachable"
                : "Checking local engine…"}
            </span>
            <span>Access is provisioned by your administrator</span>
          </div>
        </div>
      </section>
    </div>
  );
};

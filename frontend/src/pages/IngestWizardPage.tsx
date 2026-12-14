import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  ChevronRight,
  Clock3,
  Database,
  FileText,
  FlaskConical,
  FolderOpen,
  FolderPlus,
  Languages,
  Lock,
  Map as MapIcon,
  Play,
  RefreshCw,
  ScrollText,
  Search,
} from "lucide-react";
import { forensicApi } from "../api/client";
import type { ForensicCase, OfficerProfile, PipelineState } from "../types/forensic";
import { AppShell, type NavItem } from "../components/agent/AppShell";
import { GlideMenu } from "../components/beautiful/GlideMenu";
import { AgentLoader, Banner, EmptyState, Skeleton, Spinner, ToolChip } from "../components/agent/primitives";
import { useToast } from "../components/ui/Toast";

interface IngestWizardPageProps {
  officer: OfficerProfile;
  onOpenCase: (c: ForensicCase, pipeline?: PipelineState) => void;
  onLogout: () => void;
}

const NAV: NavItem[] = [
  { id: "launch", label: "Cases", icon: FolderOpen },
  { id: "review", label: "Lead review", icon: Bot, disabled: true },
  { id: "map", label: "GIS trail", icon: MapIcon, disabled: true },
  { id: "custody", label: "Custody ledger", icon: ScrollText, disabled: true },
];

const RUN_STEPS = ["Ingest", "Detect", "Track", "Re-ID", "Handoff", "Drift", "GIS", "Dossier"];

type FieldKey = "fir" | "ps" | "title";

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export const IngestWizardPage: React.FC<IngestWizardPageProps> = ({ officer, onOpenCase, onLogout }) => {
  const toast = useToast();
  const [cases, setCases] = useState<ForensicCase[] | null>(null);
  const [casesError, setCasesError] = useState("");
  const [caseQuery, setCaseQuery] = useState("");
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [hardwareTier, setHardwareTier] = useState("");

  const [firNumber, setFirNumber] = useState("FIR-2026-LOCAL-002");
  const [policeStation, setPoliceStation] = useState("Tiruchirappalli Cyber Crime PS");
  const [title, setTitle] = useState("Offline DVR Corridor Investigation");
  const [queryTamil, setQueryTamil] = useState(
    "நீல நிற சட்டை மற்றும் மஞ்சள் சால்வை அணிந்த நபர் வெள்ளை காரில் ஏறிச் சென்றார்"
  );
  const [queryEnglish, setQueryEnglish] = useState(
    "Person wearing blue jacket and ochre scarf boarding a white hatchback car"
  );
  const [photoPath, setPhotoPath] = useState("/app/data/synthetic_case_001/suspect_reference.png");
  const [touched, setTouched] = useState<Record<FieldKey, boolean>>({ fir: false, ps: false, title: false });

  const isAuditor = officer.role === "AUDITOR";

  const loadCases = () => {
    setCasesError("");
    setCases(null);
    forensicApi
      .listCases()
      .then((res) => setCases(res.cases))
      .catch((err) => {
        setCases([]);
        setCasesError(err instanceof Error ? err.message : "Could not load cases");
      });
  };

  useEffect(() => {
    loadCases();
    forensicApi
      .getHealth()
      .then((h) => setHardwareTier(h.hardware_tier))
      .catch(() => undefined);
  }, []);

  const fieldErrors: Record<FieldKey, string> = {
    fir: firNumber.trim().length < 3 ? "Enter an FIR number (at least 3 characters)." : "",
    ps: policeStation.trim().length < 2 ? "Enter the registering police station." : "",
    title: title.trim().length < 3 ? "Give the case a short title (at least 3 characters)." : "",
  };
  const showErr = (k: FieldKey) => (touched[k] ? fieldErrors[k] : "");

  const filteredCases = useMemo(() => {
    if (!cases) return null;
    const q = caseQuery.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter((c) => `${c.fir_number} ${c.title} ${c.police_station}`.toLowerCase().includes(q));
  }, [cases, caseQuery]);

  const handleLoadSyntheticDemo = async () => {
    setError("");
    setLoadingDemo(true);
    try {
      const res = await forensicApi.loadSyntheticDemo();
      toast.show({ tone: "ok", title: "Agent run complete", description: `${res.case.fir_number} is ready for review.` });
      onOpenCase(res.case, res.pipeline);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The synthetic demo run failed. Try again.");
      setLoadingDemo(false);
    }
  };

  const handleCreateLocalCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ fir: true, ps: true, title: true });
    if (fieldErrors.fir || fieldErrors.ps || fieldErrors.title) {
      const first = fieldErrors.fir ? "fir" : fieldErrors.ps ? "ps" : "ctitle";
      document.getElementById(first)?.focus();
      return;
    }
    setError("");
    setCreating(true);
    try {
      const created = await forensicApi.createCase({
        fir_number: firNumber.trim(),
        police_station: policeStation.trim(),
        district: "Tiruchirappalli",
        title: title.trim(),
        query_tamil: queryTamil,
        query_english: queryEnglish,
        suspect_photo_path: photoPath.trim(),
        is_synthetic_demo: false,
      });
      toast.show({ tone: "ok", title: "Case ledger initialised", description: created.fir_number });
      onOpenCase(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the FIR case.");
      setCreating(false);
    }
  };

  return (
    <AppShell
      officer={officer}
      hardwareTier={hardwareTier}
      nav={NAV}
      current="launch"
      onNavigate={() => undefined}
      onLogout={onLogout}
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
        {/* Page header */}
        <header className="animate-enter flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Mission launch</p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight">
              Good to see you, {officer.full_name.replace(/\s*\(.*\)\s*/, "").split(" ").slice(-1)[0]}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink1">
              Brief the agent with a bilingual query and a reference photo. Evidence stays read-only and every step
              is traced.
            </p>
          </div>
          {isAuditor && (
            <span className="badge">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Read-only auditor
            </span>
          )}
        </header>

        {error && (
          <div className="mt-6 animate-fade">
            <Banner tone="danger" role="alert" title="Something went wrong">
              {error}
            </Banner>
          </div>
        )}

        {/* Synthetic demo */}
        <section
          className="card animate-enter relative mt-6 overflow-hidden"
          style={{ "--i": 1 } as React.CSSProperties}
          aria-labelledby="demo-title"
        >
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-70 blur-3xl"
            style={{ background: "radial-gradient(circle, rgb(61 154 255 / 0.18), transparent 70%)" }}
            aria-hidden="true"
          />
          <div className="relative flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0 flex-1">
              <span className="badge badge-warn">
                <FlaskConical className="h-3 w-3" aria-hidden="true" />
                Synthetic demo pack
              </span>
              <h2 id="demo-title" className="mt-3 text-lg font-semibold tracking-tight">
                Corridor investigation with a +862 s DVR clock drift
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-ink1">
                Four watermarked synthetic DVR clips, one reference image, Tamil and English queries, plate{" "}
                <span className="mono text-ink0">TN 45 BX 7821</span> and offline ANPR/FASTag CSVs. The agent runs
                all eight stages in one go. No real police or citizen data.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <ToolChip icon={Database} label="4 clips" detail="watermarked" />
                <ToolChip icon={Languages} label="ta→en" detail="offline NMT" />
                <ToolChip label="anpr+fastag" detail="csv join" />
                <ToolChip icon={Clock3} label="drift +862s" detail="RANSAC" />
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-stretch gap-2 md:items-end">
              <button
                type="button"
                disabled={loadingDemo || isAuditor}
                onClick={handleLoadSyntheticDemo}
                className="btn btn-primary btn-lg"
              >
                {loadingDemo ? <Spinner className="h-4 w-4 text-white" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                {loadingDemo ? "Agent running…" : "Run synthetic demo"}
              </button>
              <span className="text-xs text-ink2 md:text-right">
                {isAuditor ? "Auditors can open existing cases only" : "Takes a few seconds on CPU"}
              </span>
            </div>
          </div>
          {loadingDemo && (
            <div className="relative border-t border-line p-5 sm:p-6">
              <AgentLoader
                label="Agent is running the 8-stage pipeline"
                steps={RUN_STEPS}
                hint="You’ll land in lead review as soon as the run finishes."
              />
            </div>
          )}
        </section>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Case ledger */}
          <section
            className="card animate-enter flex flex-col lg:col-span-5 lg:row-start-1 lg:col-start-8"
            style={{ "--i": 2 } as React.CSSProperties}
            aria-labelledby="ledger-title"
          >
            <div className="card-header">
              <div>
                <h2 id="ledger-title" className="text-sm font-semibold">
                  Authorised cases
                </h2>
                <p className="text-xs text-ink2">
                  {cases ? `${cases.length} FIR${cases.length === 1 ? "" : "s"} you can open` : "Loading…"}
                </p>
              </div>
              <button type="button" onClick={loadCases} className="btn btn-ghost btn-sm btn-icon" aria-label="Refresh cases">
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
            {cases && cases.length > 4 && (
              <div className="border-b border-line p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink2" aria-hidden="true" />
                  <input
                    type="search"
                    value={caseQuery}
                    onChange={(e) => setCaseQuery(e.target.value)}
                    placeholder="Search FIR, title, station"
                    aria-label="Search cases"
                    className="input pl-9"
                  />
                </div>
              </div>
            )}
            <div className="max-h-[560px] flex-1 overflow-y-auto p-2">
              {filteredCases === null ? (
                <div className="space-y-2 p-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="space-y-2 rounded-md p-3">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3.5 w-full" />
                      <Skeleton className="h-3 w-2/3" />
                    </div>
                  ))}
                </div>
              ) : casesError ? (
                <EmptyState
                  icon={FileText}
                  title="Couldn’t load cases"
                  hint={casesError}
                  action={
                    <button type="button" onClick={loadCases} className="btn btn-secondary btn-sm">
                      <RefreshCw className="h-3.5 w-3.5" /> Try again
                    </button>
                  }
                />
              ) : filteredCases.length === 0 ? (
                <EmptyState
                  icon={FolderOpen}
                  title={caseQuery ? "No matching cases" : "No cases yet"}
                  hint={caseQuery ? "Try a different FIR number or station." : "Run the synthetic demo or register a new FIR to get started."}
                />
              ) : (
                <GlideMenu highlightClassName="rounded-[10px] bg-hover">
                <ul className="relative z-10 space-y-0.5">
                  {filteredCases.map((c, i) => (
                    <li key={c.case_id} className="animate-enter" style={{ "--i": i } as React.CSSProperties}>
                      <button
                        type="button"
                        onClick={() => onOpenCase(c)}
                        data-menu-row
                        className="group flex w-full items-start gap-3 rounded-[10px] p-3 text-left transition-transform duration-150 active:scale-[0.99]"
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface2">
                          {c.is_synthetic_demo ? (
                            <FlaskConical className="h-4 w-4 text-warn" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4 text-ink2" aria-hidden="true" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="mono truncate text-sm font-medium text-ink0">{c.fir_number}</span>
                            <span className="badge h-5 px-2 text-2xs">{c.status}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-ink1">{c.title.replace("[SYNTHETIC DEMO] ", "")}</span>
                          <span className="mt-0.5 block truncate text-xs text-ink2">
                            {c.police_station.replace(" [SYNTHETIC DEMO]", "")} · {formatDate(c.created_at)}
                          </span>
                        </span>
                        <ChevronRight
                          className="mt-2 h-4 w-4 shrink-0 text-ink3 transition-transform duration-base ease-out group-hover:translate-x-0.5 group-hover:text-ink1"
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
                </GlideMenu>
              )}
            </div>
          </section>

          {/* New case composer */}
          <form
            onSubmit={handleCreateLocalCase}
            noValidate
            className="card animate-enter lg:col-span-7 lg:row-start-1 lg:col-start-1"
            style={{ "--i": 3 } as React.CSSProperties}
            aria-labelledby="new-case-title"
          >
            <div className="card-header">
              <div>
                <h2 id="new-case-title" className="text-sm font-semibold">
                  Register a new FIR
                </h2>
                <p className="text-xs text-ink2">Evidence is ingested read-only and hashed on arrival</p>
              </div>
              <FolderPlus className="h-4 w-4 text-ink2" aria-hidden="true" />
            </div>

            <fieldset disabled={isAuditor || creating} className="space-y-5 p-5 sm:p-6">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="fir">
                    FIR number
                  </label>
                  <input
                    id="fir"
                    type="text"
                    required
                    value={firNumber}
                    onChange={(e) => setFirNumber(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, fir: true }))}
                    className="input mono"
                    aria-invalid={showErr("fir") ? true : undefined}
                    aria-describedby={showErr("fir") ? "fir-err" : undefined}
                  />
                  {showErr("fir") && (
                    <p id="fir-err" className="hint text-danger">
                      {showErr("fir")}
                    </p>
                  )}
                </div>
                <div>
                  <label className="label" htmlFor="ps">
                    Police station
                  </label>
                  <input
                    id="ps"
                    type="text"
                    required
                    value={policeStation}
                    onChange={(e) => setPoliceStation(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, ps: true }))}
                    className="input"
                    aria-invalid={showErr("ps") ? true : undefined}
                    aria-describedby={showErr("ps") ? "ps-err" : undefined}
                  />
                  {showErr("ps") && (
                    <p id="ps-err" className="hint text-danger">
                      {showErr("ps")}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="label" htmlFor="ctitle">
                  Case title
                </label>
                <input
                  id="ctitle"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, title: true }))}
                  className="input"
                  aria-invalid={showErr("title") ? true : undefined}
                  aria-describedby={showErr("title") ? "title-err" : undefined}
                />
                {showErr("title") && (
                  <p id="title-err" className="hint text-danger">
                    {showErr("title")}
                  </p>
                )}
              </div>

              <div className="inset space-y-4 p-4">
                <div className="flex items-center gap-2">
                  <Languages className="h-4 w-4 text-accentSoft" aria-hidden="true" />
                  <span className="text-sm font-medium">Investigative brief</span>
                  <span className="text-xs text-ink2">Bilingual · translated offline</span>
                </div>
                <div>
                  <label className="label" htmlFor="qta" lang="ta">
                    Tamil · தமிழ்
                  </label>
                  <textarea
                    id="qta"
                    rows={2}
                    lang="ta"
                    value={queryTamil}
                    onChange={(e) => setQueryTamil(e.target.value)}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="qen">
                    English
                  </label>
                  <textarea
                    id="qen"
                    rows={2}
                    value={queryEnglish}
                    onChange={(e) => setQueryEnglish(e.target.value)}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="label" htmlFor="photo">
                  Suspect reference photo
                </label>
                <input
                  id="photo"
                  type="text"
                  spellCheck={false}
                  value={photoPath}
                  onChange={(e) => setPhotoPath(e.target.value)}
                  className="input mono text-sm"
                  aria-describedby="photo-hint"
                />
                <p id="photo-hint" className="hint">
                  Absolute path on this workstation. The file is opened read-only and its SHA-256 is recorded.
                </p>
              </div>
            </fieldset>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 sm:px-6">
              <span className="text-xs text-ink2">
                {isAuditor ? "Auditors cannot register cases." : "The new case opens in the workbench once its ledger is created."}
              </span>
              <button type="submit" disabled={isAuditor || creating} className="btn btn-primary">
                {creating ? <Spinner className="h-4 w-4 text-white" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
                {creating ? "Creating…" : "Create case ledger"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
};

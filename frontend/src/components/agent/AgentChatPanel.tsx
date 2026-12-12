import React, { useEffect, useRef, useState } from "react";
import {
  AtSign,
  Bot,
  CornerDownLeft,
  Loader2,
  SendHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { forensicApi } from "../../api/client";
import type {
  AuditEvent,
  CandidateLead,
  ClockOffsetRecord,
  ForensicCase,
  GisPayload,
} from "../../types/forensic";
import { ThinkingTrace, ToolChip } from "./primitives";

/* ------------------------------------------------------------------ */
/* Agent Chat — Beautiful UI chat + streaming + thinking + tool chips.  */
/* A local advisory agent over live case data. 100% offline: every     */
/* answer is computed from real ledger API calls (shown as tool chips) */
/* with a streamed reply, reasoning trace, and follow-up suggestions.  */
/* Advisory only — verdicts stay in the human approval dock.           */
/* ------------------------------------------------------------------ */

interface ToolCall {
  label: string;
  detail: string;
  ms: number;
}

interface ChatMessage {
  id: number;
  role: "officer" | "agent";
  text: string;
  thinking?: string[];
  tools?: ToolCall[];
  followUps?: string[];
  elapsedSec?: number;
}

interface AuditBundle {
  verification: { valid: boolean; checked_count: number; chain_head_hash?: string };
  events: AuditEvent[];
}

type Intent =
  | "help"
  | "summary"
  | "holds"
  | "drift"
  | "plates"
  | "audit"
  | "gis"
  | "lead"
  | "verdict";

const FOLLOW_UPS_HOME = [
  "Summarize this case",
  "Which leads are held?",
  "Explain the drift",
  "Show FASTag links",
];

function detectIntent(raw: string): Intent {
  const q = raw.toLowerCase();
  if (/^(help|\/help|\/|\?)/.test(q.trim()) || q.includes("what can you")) return "help";
  if (q.includes("hold") || q.includes("gate") || q.includes("review") || q.includes("below"))
    return "holds";
  if (
    q.includes("drift") ||
    q.includes("clock") ||
    q.includes("calibrat") ||
    q.includes("offset") ||
    q.includes("osd")
  )
    return "drift";
  if (
    q.includes("plate") ||
    q.includes("fastag") ||
    q.includes("fastag") ||
    q.includes("vehicle") ||
    q.includes("handoff") ||
    q.includes("hand-off") ||
    q.includes("car ")
  )
    return "plates";
  if (
    q.includes("audit") ||
    q.includes("custody") ||
    q.includes("chain") ||
    q.includes("ledger") ||
    q.includes("verif")
  )
    return "audit";
  if (
    q.includes("gis") ||
    q.includes("map") ||
    q.includes("timeline") ||
    q.includes("route") ||
    q.includes("trail") ||
    q.includes("ist")
  )
    return "gis";
  if (
    q.includes("summar") ||
    q.includes("overview") ||
    q.includes("brief") ||
    q.includes("status") ||
    q.includes("case")
  )
    return "summary";
  if (
    q.includes("accept") ||
    q.includes("reject") ||
    q.includes("flag") ||
    q.includes("verdict") ||
    q.includes("rule")
  )
    return "verdict";
  if (/cam|trk|trk_|lead|tracklet|tn\s?\d/.test(q)) return "lead";
  return "help";
}

const fmtConf = (v: number) => v.toFixed(4);
const fmtSec = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}s`;

export const AgentChatPanel: React.FC<{
  activeCase: ForensicCase;
  onClose: () => void;
}> = ({ activeCase, onClose }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<number | null>(null);
  const [visibleChars, setVisibleChars] = useState(0);
  const idRef = useRef(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cache = useRef<{
    leads?: CandidateLead[];
    drift?: ClockOffsetRecord[];
    gis?: GisPayload;
    audit?: AuditBundle;
  }>({});

  // Reset the briefing when the case changes.
  useEffect(() => {
    cache.current = {};
    idRef.current = 1;
    setMessages([
      {
        id: 0,
        role: "agent",
        text:
          `Briefed on ${activeCase.fir_number} — ${activeCase.title}.\n\n` +
          `Ask me about leads, holds, drift, FASTag links, the GIS trail, or custody. ` +
          `I reason over live ledger data only, and I'm advisory — rulings stay with you in the approval dock.`,
        followUps: FOLLOW_UPS_HOME,
      },
    ]);
    setStreamingId(null);
    setVisibleChars(0);
    setBusy(false);
  }, [activeCase.case_id, activeCase.fir_number, activeCase.title]);

  // Streaming ticker.
  useEffect(() => {
    if (streamingId === null) return;
    const msg = messages.find((m) => m.id === streamingId);
    if (!msg) {
      setStreamingId(null);
      return;
    }
    if (visibleChars >= msg.text.length) {
      setStreamingId(null);
      return;
    }
    const id = window.setTimeout(() => setVisibleChars((c) => c + 4), 14);
    return () => window.clearTimeout(id);
  }, [streamingId, visibleChars, messages]);

  // Keep the latest reply in view.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.length, visibleChars, busy]);

  const timed = async <T,>(
    label: string,
    detail: (r: T) => string,
    tools: ToolCall[],
    fn: () => Promise<T>
  ): Promise<T> => {
    const t0 = performance.now();
    const out = await fn();
    tools.push({ label, detail: detail(out), ms: Math.round(performance.now() - t0) });
    return out;
  };

  const getLeads = (tools: ToolCall[]) => {
    if (cache.current.leads) return Promise.resolve(cache.current.leads);
    return timed(
      "fetch-leads",
      (r: { leads: CandidateLead[] }) => `${r.leads.length} leads`,
      tools,
      () => forensicApi.getLeads(activeCase.case_id)
    ).then((r) => (cache.current.leads = r.leads));
  };
  const getDrift = (tools: ToolCall[]) => {
    if (cache.current.drift) return Promise.resolve(cache.current.drift);
    return timed(
      "fetch-drift",
      (r: { clock_offsets: ClockOffsetRecord[] }) => `${r.clock_offsets.length} cameras`,
      tools,
      () => forensicApi.getDrift(activeCase.case_id)
    ).then((r) => (cache.current.drift = r.clock_offsets));
  };
  const getGis = (tools: ToolCall[]) => {
    if (cache.current.gis) return Promise.resolve(cache.current.gis);
    return timed(
      "fetch-gis",
      (r: GisPayload) => `${r.summary.node_count} nodes`,
      tools,
      () => forensicApi.getGis(activeCase.case_id)
    ).then((r) => (cache.current.gis = r));
  };
  const getAudit = (tools: ToolCall[]) => {
    if (cache.current.audit) return Promise.resolve(cache.current.audit);
    return timed(
      "fetch-audit",
      (r: AuditBundle) => `${r.verification.checked_count} entries`,
      tools,
      () => forensicApi.getAudit(activeCase.case_id)
    ).then((r) => (cache.current.audit = r));
  };

  const compose = async (
    intent: Intent,
    query: string,
    thinking: string[],
    tools: ToolCall[]
  ): Promise<{ text: string; followUps: string[] }> => {
    const home = FOLLOW_UPS_HOME;
    switch (intent) {
      case "help": {
        thinking.push("No case-data intent detected — answering from console capabilities.");
        return {
          text:
            `Here's what I can do on ${activeCase.fir_number}:\n\n` +
            `• "Summarize this case" — verdicts, holds, drift, custody status\n` +
            `• "Which leads are held?" — every lead under the 0.90 gate\n` +
            `• "Explain the drift" — per-camera DVR clock offsets\n` +
            `• "Show FASTag links" — person→vehicle handoffs and plates\n` +
            `• "Show the timeline" — calibrated IST trail and anomalies\n` +
            `• "Audit status?" — hash-chain verification and recent rulings\n` +
            `• "Lead CAM_03…" — deep-dive a camera, tracklet, or plate\n\n` +
            `Try one, or tap a suggestion below.`,
          followUps: home,
        };
      }
      case "summary": {
        thinking.push("Intent: case summary — pulling leads, drift, GIS, and audit in parallel.");
        const [leads, drift, gis, audit] = await Promise.all([
          getLeads(tools),
          getDrift(tools),
          getGis(tools),
          getAudit(tools),
        ]);
        const acc = leads.filter((l) => l.officer_verdict === "ACCEPTED").length;
        const rej = leads.filter((l) => l.officer_verdict === "REJECTED").length;
        const flg = leads.filter((l) => l.officer_verdict === "FLAGGED").length;
        const holds = leads.filter(
          (l) => l.gate_status === "HOLD_MANUAL_REVIEW" && l.officer_verdict === "PENDING"
        );
        const avg = leads.length
          ? leads.reduce((a, l) => a + l.fused_confidence, 0) / leads.length
          : 0;
        const maxDrift = drift.reduce((a, r) => Math.max(a, Math.abs(r.estimated_offset_sec)), 0);
        thinking.push(
          `Aggregated ${leads.length} leads, ${drift.length} offsets, ${gis.summary.node_count} GIS nodes.`
        );
        return {
          text:
            `Case ${activeCase.fir_number} at a glance:\n\n` +
            `• Leads: ${leads.length} total — ${acc} accepted, ${flg} flagged, ${rej} rejected, ` +
            `${leads.length - acc - flg - rej} pending (avg fused ${fmtConf(avg)})\n` +
            `• Officer gate: ${holds.length} lead${holds.length === 1 ? "" : "s"} held under 0.90 awaiting your ruling\n` +
            `• Drift: max |offset| ${maxDrift.toFixed(1)}s across ${drift.length} cameras, bit-preserving sidecars\n` +
            `• Trail: ${gis.summary.node_count} nodes · ${gis.summary.total_distance_km.toFixed(2)} km · ` +
            `${gis.summary.anomaly_count} speed anomal${gis.summary.anomaly_count === 1 ? "y" : "ies"}\n` +
            `• Custody: hash chain ${audit.verification.valid ? "VERIFIED" : "TAMPER MISMATCH"} ` +
            `(${audit.verification.checked_count} entries)`,
          followUps: ["Which leads are held?", "Explain the drift", "Audit status?"],
        };
      }
      case "holds": {
        thinking.push("Intent: held leads — filtering gate holds still pending a verdict.");
        const leads = await getLeads(tools);
        const holds = leads
          .filter((l) => l.gate_status === "HOLD_MANUAL_REVIEW" && l.officer_verdict === "PENDING")
          .sort((a, b) => b.fused_confidence - a.fused_confidence);
        thinking.push(`${holds.length} undecided holds out of ${leads.length} leads.`);
        if (!holds.length)
          return {
            text: `Clear board — no leads are currently held under the 0.90 gate. ${
              leads.length ? "Every lead has either passed the gate or been ruled." : "No leads yet — run the agent pipeline first."
            }`,
            followUps: home,
          };
        const lines = holds
          .slice(0, 8)
          .map(
            (l, i) =>
              `${i + 1}. ${l.camera_id} · ${fmtConf(l.fused_confidence)} · face ${l.face_score.toFixed(3)} / body ${l.body_score.toFixed(3)} / text ${l.text_score.toFixed(3)}`
          );
        return {
          text:
            `${holds.length} lead${holds.length === 1 ? "" : "s"} need${holds.length === 1 ? "s" : ""} your ruling (highest confidence first):\n\n` +
            lines.join("\n") +
            (holds.length > 8 ? `\n…plus ${holds.length - 8} more in the queue.` : "") +
            `\n\nNavigate with J / K, inspect the raw frame, then A / F / R to rule.`,
          followUps: [`Lead ${holds[0].camera_id}`, "Summarize this case", "Show FASTag links"],
        };
      }
      case "drift": {
        thinking.push("Intent: drift report — reading clock calibration sidecars.");
        const offsets = await getDrift(tools);
        thinking.push(`${offsets.length} calibrated cameras.`);
        if (!offsets.length)
          return {
            text: `No DVR clock calibrations yet — they appear once the agent run completes Stage 6 (drift).`,
            followUps: home,
          };
        const lines = offsets.map(
          (r) =>
            `• ${r.camera_id}: Δ ${fmtSec(r.estimated_offset_sec)} · MAE ${r.residual_mae_sec.toFixed(3)}s · ${r.inlier_pair_count} inliers · ${r.solver_method}`
        );
        return {
          text:
            `DVR clock calibration (bit-preserving — raw bytes untouched):\n\n` +
            lines.join("\n") +
            `\n\nOffsets come from background plates matched against UTC FASTag anchors via RANSAC + Huber.`,
          followUps: ["Show the timeline", "Show FASTag links", "Summarize this case"],
        };
      }
      case "plates": {
        thinking.push("Intent: vehicle handoffs — joining leads to ANPR/FASTag links.");
        const leads = await getLeads(tools);
        const linked = leads.filter((l) => l.handoff);
        thinking.push(`${linked.length} leads carry a vehicle handoff.`);
        if (!linked.length)
          return {
            text: `No person→vehicle handoffs on this case yet — no validated plates or FASTag joins. Check the Agent Run trace for Stage 5 (handoff).`,
            followUps: home,
          };
        const lines = linked.map(
          (l) =>
            `• ${l.camera_id}: ${l.handoff!.plate_validated} · conf ${l.handoff!.handoff_confidence.toFixed(3)} · ` +
            `dwell→depart ${l.handoff!.dwell_to_departure_sec.toFixed(1)}s @ ${l.handoff!.fastag_plaza_name || "local ANPR"}${
              l.handoff!.speed_anomaly_flag ? " · SPEED ANOMALY" : ""
            }`
        );
        return {
          text: `FASTag / ANPR handoffs:\n\n${lines.join("\n")}\n\nKinematics gate: dwell-to-departure ≤ 30.0 s with corridor speed bounds.`,
          followUps: ["Show the timeline", "Which leads are held?", "Summarize this case"],
        };
      }
      case "audit": {
        thinking.push("Intent: custody status — verifying the hash chain and recent rulings.");
        const audit = await getAudit(tools);
        thinking.push(
          `Chain ${audit.verification.valid ? "valid" : "INVALID"} across ${audit.verification.checked_count} entries.`
        );
        const recent = [...audit.events].slice(-5).reverse();
        const lines = recent.map(
          (e) => `• #${e.audit_id} ${e.action_type} — ${e.actor_badge_id} (${e.actor_role})`
        );
        return {
          text:
            `Custody ledger: ${audit.verification.valid ? "VERIFIED ✓" : "TAMPER MISMATCH ✗"} — ` +
            `${audit.verification.checked_count} hash-chained entries` +
            (audit.verification.chain_head_hash
              ? `, head ${audit.verification.chain_head_hash.slice(0, 12)}…` : "") +
            (lines.length ? `\n\nLatest rulings:\n${lines.join("\n")}` : "\n\nNo rulings recorded yet."),
          followUps: ["Summarize this case", "Which leads are held?", "Show the timeline"],
        };
      }
      case "gis": {
        thinking.push("Intent: trail report — reading the calibrated IST timeline.");
        const gis = await getGis(tools);
        thinking.push(`${gis.summary.node_count} nodes, ${gis.anomaly_flags.length} anomalies.`);
        if (!gis.timeline_ist.length)
          return {
            text: `No geospatial timeline nodes yet — they appear once the agent run completes Stage 7 (GIS).`,
            followUps: home,
          };
        const lines = gis.timeline_ist
          .slice(0, 10)
          .map(
            (n, i) =>
              `${i + 1}. ${n.node_id} · IST ${n.calibrated_ist_ts} · Δ ${fmtSec(n.applied_offset_sec)}${
                n.plate_validated ? ` · ${n.plate_validated}` : ""
              }`
          );
        const anoms = gis.anomaly_flags.map((f) => `⚠ ${f.leg}: ${f.implied_speed_kmh} km/h — ${f.reason}`);
        return {
          text:
            `Calibrated IST trail (${gis.summary.total_distance_km.toFixed(2)} km, ` +
            `${gis.summary.total_dwell_sec.toFixed(0)}s dwell):\n\n` +
            lines.join("\n") +
            (gis.timeline_ist.length > 10 ? `\n…plus ${gis.timeline_ist.length - 10} more nodes.` : "") +
            (anoms.length ? `\n\n${anoms.join("\n")}` : "\n\nNo impossible-speed anomalies."),
          followUps: ["Explain the drift", "Show FASTag links", "Summarize this case"],
        };
      }
      case "lead": {
        thinking.push("Intent: lead deep-dive — searching cameras, tracklets, and plates.");
        const leads = await getLeads(tools);
        const q = query.toLowerCase();
        const camMatch = q.match(/cam[_\s-]?0?(\d+)/);
        const hit =
          (camMatch && leads.find((l) => l.camera_id.toLowerCase().includes(camMatch[1].padStart(2, "0")))) ||
          leads.find(
            (l) =>
              (l.tracklet_id && q.includes(l.tracklet_id.toLowerCase())) ||
              (l.handoff?.plate_validated &&
                q.replace(/\s+/g, "").includes(l.handoff.plate_validated.replace(/\s+/g, "").toLowerCase())) ||
              q.includes(l.camera_id.toLowerCase())
          ) ||
          leads[0];
        if (!hit)
          return { text: `No leads on this case yet — run the agent pipeline first.`, followUps: home };
        thinking.push(`Resolved to ${hit.camera_id} · ${hit.tracklet_id}.`);
        return {
          text:
            `${hit.camera_id} — ${hit.camera_name}\n\n` +
            `• Fused ${fmtConf(hit.fused_confidence)} · gate ${hit.gate_status} · verdict ${hit.officer_verdict}\n` +
            `• Face ${hit.face_score.toFixed(4)} · body ${hit.body_score.toFixed(4)} · text ${hit.text_score.toFixed(4)} · handoff ${hit.handoff_score.toFixed(4)}\n` +
            `• Calibrated IST ${hit.calibrated_ist_ts || "pending"} · Δ ${fmtSec(hit.offset_applied_sec)}\n` +
            `• SHA-256 ${(hit.clip_sha256 || hit.raw_frame_sha256 || "").slice(0, 24)}…\n` +
            (hit.handoff
              ? `• Vehicle: ${hit.handoff.plate_validated} @ ${hit.handoff.handoff_confidence.toFixed(3)}\n`
              : "") +
            (hit.officer_verdict === "PENDING"
              ? `\nStill awaiting your ruling — open Evidence, inspect, then A / F / R.`
              : `\nRuled ${hit.officer_verdict} by ${hit.adjudicated_by ?? "—"}.`),
          followUps: ["Which leads are held?", "Show FASTag links", "Summarize this case"],
        };
      }
      case "verdict": {
        thinking.push("Verdict guidance requested — advisory only, no state changes from chat.");
        return {
          text:
            `I stay advisory — rulings happen only in the approval dock so every verdict is deliberate and hash-chained.\n\n` +
            `To rule: select a lead (J / K), inspect the raw frame + SHA-256 in Evidence, add a note, then Accept (A), Flag (F), or Reject (R). Leads under 0.90 fused confidence are held for mandatory review.\n\n` +
            `Want me to queue up the holds first?`,
          followUps: ["Which leads are held?", "Summarize this case"],
        };
      }
    }
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy || streamingId !== null) return;
    const officerMsg: ChatMessage = { id: idRef.current++, role: "officer", text };
    setMessages((m) => [...m, officerMsg]);
    setInput("");
    setBusy(true);
    const t0 = performance.now();
    const thinking: string[] = [`Brief locked to ${activeCase.fir_number}.`];
    const tools: ToolCall[] = [];
    try {
      const intent = detectIntent(text);
      thinking.push(`Parsed intent: ${intent}.`);
      const { text: reply, followUps } = await compose(intent, text, thinking, tools);
      const elapsedSec = (performance.now() - t0) / 1000;
      thinking.push(`Answer composed in ${elapsedSec.toFixed(1)}s from ${tools.length} tool call${tools.length === 1 ? "" : "s"}.`);
      const agentMsg: ChatMessage = {
        id: idRef.current++,
        role: "agent",
        text: reply,
        thinking,
        tools,
        followUps,
        elapsedSec,
      };
      setMessages((m) => [...m, agentMsg]);
      setVisibleChars(0);
      setStreamingId(agentMsg.id);
    } catch (err) {
      const agentMsg: ChatMessage = {
        id: idRef.current++,
        role: "agent",
        text: `I couldn't reach the case ledger (${err instanceof Error ? err.message : "request failed"}). Your session may have expired — try again, or re-sign-in.`,
        thinking,
        tools,
        followUps: FOLLOW_UPS_HOME,
      };
      setMessages((m) => [...m, agentMsg]);
      setVisibleChars(0);
      setStreamingId(agentMsg.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-2.5 border-b border-ink/10 bg-card px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-agent/40 bg-agent/10">
          <Bot className="h-4 w-4 text-agentSoft" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-bold text-ink">Case Agent</span>
            {busy || streamingId !== null ? (
              <span className="agent-pill agent-pill-agent !py-0">
                <Loader2 className="h-3 w-3 animate-spin" /> reasoning
              </span>
            ) : (
              <span className="agent-pill agent-pill-signal !py-0">ready</span>
            )}
          </div>
          <div className="font-forensic-mono truncate text-[10px] text-faint">
            @{activeCase.fir_number} · offline · ledger only
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="agent-btn-ghost !border-0 !p-2"
          title="Close agent chat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.map((m) => {
          if (m.role === "officer") {
            return (
              <div key={m.id} className="flex justify-end">
                <div className="agent-chat-officer max-w-[85%] px-3.5 py-2 text-[12px] font-medium">
                  {m.text}
                </div>
              </div>
            );
          }
          const isStreaming = streamingId === m.id;
          const shown = isStreaming ? m.text.slice(0, visibleChars) : m.text;
          return (
            <div key={m.id} className="agent-fade-up space-y-1.5">
              <div className="agent-chat-agent max-w-[95%] px-3.5 py-2.5">
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-faint">
                  <Sparkles className="h-3 w-3 text-agentSoft" />
                  <span>Agent</span>
                  {typeof m.elapsedSec === "number" && (
                    <span className="font-forensic-mono normal-case tracking-normal">
                      · {m.elapsedSec.toFixed(1)}s
                    </span>
                  )}
                </div>
                {m.thinking && m.thinking.length > 0 && (
                  <div className="mb-2">
                    <ThinkingTrace
                      title="Reasoning trace"
                      subtitle={`${m.thinking.length} steps`}
                      status={isStreaming ? "RUNNING" : "COMPLETED"}
                    >
                      <ol className="list-decimal space-y-0.5 pl-4">
                        {m.thinking.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ol>
                    </ThinkingTrace>
                  </div>
                )}
                <div className="whitespace-pre-wrap text-[12px] leading-relaxed text-ink">
                  {shown}
                  {isStreaming && <span className="agent-caret ml-0.5" />}
                </div>
                {m.tools && m.tools.length > 0 && !isStreaming && (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-ink/10 pt-2">
                    {m.tools.map((t) => (
                      <ToolChip key={t.label} label={t.label} detail={`${t.detail} · ${t.ms}ms`} />
                    ))}
                  </div>
                )}
              </div>
              {m.followUps && m.followUps.length > 0 && !isStreaming && (
                <div className="flex flex-wrap gap-1.5 pl-1">
                  {m.followUps.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => send(f)}
                      className="agent-btn-ghost !rounded-full !py-1 !text-[11px]"
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {busy && streamingId === null && (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-agentSoft" />
            <span>Consulting the ledger…</span>
            <span className="agent-caret" />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-ink/10 bg-card px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="agent-pill agent-pill-agent hidden sm:inline-flex">
            <AtSign className="h-3 w-3" />
            <span className="font-forensic-mono max-w-[140px] truncate text-[10px]">
              {activeCase.fir_number}
            </span>
          </span>
          <div className="relative flex-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && input.trim()) send(input);
              }}
              placeholder="Ask about leads, drift, plates, custody… (/help)"
              className="agent-input pr-9 text-[12px]"
              aria-label="Ask the case agent"
            />
            <CornerDownLeft className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          </div>
          <button
            type="button"
            onClick={() => send(input)}
            disabled={!input.trim() || busy || streamingId !== null}
            className="agent-btn-primary !px-3 !py-2"
            title="Send to agent"
          >
            <SendHorizontal className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-1.5 px-1 text-[10px] text-faint">
          Advisory only — verdicts stay in the approval dock · offline · no cloud egress
        </div>
      </div>
    </div>
  );
};

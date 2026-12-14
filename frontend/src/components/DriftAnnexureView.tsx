import React from "react";
import { Clock3, FileLock2, ShieldCheck } from "lucide-react";
import type { ClockOffsetRecord } from "../types/forensic";
import { Banner, EmptyState, Stat } from "./agent/primitives";
import { SentPill } from "./beautiful/Recommendation";

interface DriftAnnexureViewProps {
  clockOffsets: ClockOffsetRecord[];
}

const sign = (n: number) => (n >= 0 ? "+" : "");

/** Included / excluded mark from the beautifului.dev DiffTable. */
const IncludedMark: React.FC<{ included: boolean }> = ({ included }) => (
  <span
    role="img"
    aria-label={included ? "Inlier, used in the fit" : "Outlier, excluded by RANSAC"}
    className={`flex size-4.5 shrink-0 items-center justify-center rounded-[5px] text-white ${included ? "bg-green" : "bg-red"}`}
  >
    {included ? (
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6L9 17l-5-5" />
      </svg>
    ) : (
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true">
        <path d="M6 12h12" />
      </svg>
    )}
  </span>
);

export const DriftAnnexureView: React.FC<DriftAnnexureViewProps> = ({ clockOffsets }) => {
  if (!clockOffsets.length) {
    return (
      <div className="card">
        <EmptyState icon={Clock3} title="No clock calibrations yet" hint="DVR drift sidecars appear here once the agent completes Stage 6." />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Banner tone="ok" icon={ShieldCheck} title="Bit-preserving calibration">
        Offsets live in HMAC-SHA256 signed sidecars. Raw seized DVR bitstreams are never modified.
      </Banner>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {clockOffsets.map((rec, i) => {
          const inliers = rec.matched_vehicles.filter((v) => v.is_inlier).length;
          const outliers = rec.matched_vehicles.length - inliers;
          return (
            <section
              key={rec.offset_id}
              className="card animate-enter overflow-hidden"
              style={{ "--i": i } as React.CSSProperties}
              aria-label={`Clock calibration for ${rec.camera_id}`}
            >
              <div className="card-bar">
                <div className="min-w-0">
                  <h3 className="mono truncate text-[12.5px] font-medium text-ink">{rec.camera_id}</h3>
                  <p className="truncate text-[11.5px] text-ink-3">{rec.solver_method}</p>
                </div>
                <span className="mono shrink-0 rounded-full bg-orange-tint px-2.5 py-1 text-[13px] font-semibold text-orange">
                  {sign(rec.estimated_offset_sec)}
                  {rec.estimated_offset_sec.toFixed(2)} s
                </span>
              </div>

              <div className="grid grid-cols-3 gap-4 border-b border-line px-3.5 py-2.5">
                <Stat label="Residual MAE" value={`${rec.residual_mae_sec.toFixed(3)} s`} />
                <Stat label="Inlier pairs" value={rec.inlier_pair_count} />
                <Stat label="Matched vehicles" value={`${inliers}/${rec.matched_vehicles.length}`} />
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] table-fixed border-collapse text-left">
                  <colgroup>
                    <col className="w-[26%]" />
                    <col className="w-[30%]" />
                    <col className="w-[20%]" />
                    <col className="w-[24%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-line">
                      {["Plate", "DVR OSD", "Offset", "RANSAC fit"].map((h, idx) => (
                        <th key={h} className={`px-3.5 py-2 text-[12px] font-medium text-ink-3 ${idx >= 2 ? "text-right" : ""}`}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rec.matched_vehicles.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3.5 py-6 text-center text-[12.5px] text-ink-3">
                          No shared background vehicles. This is the reference or manual-anchor camera.
                        </td>
                      </tr>
                    ) : (
                      rec.matched_vehicles.map((veh, idx) => {
                        const out = !veh.is_inlier;
                        return (
                          <tr
                            key={`${veh.plate_number}-${idx}`}
                            className="border-b border-line last:border-0"
                            style={{ background: out ? "var(--red-tint)" : undefined, animation: `fade-in 250ms ease-out ${idx * 60}ms both` }}
                          >
                            <td className="mono truncate px-3.5 py-2 text-[13px] font-medium" style={{ color: out ? "var(--red)" : "var(--ink)" }}>
                              {veh.plate_number}
                            </td>
                            <td className="mono truncate px-3.5 py-2 text-[11.5px] text-ink-2" title={`UTC anchor ${veh.anchor_utc}`}>
                              {veh.camera_raw_osd_utc}
                            </td>
                            <td
                              className="mono px-3.5 py-2 text-right text-[12px]"
                              style={{
                                color: out ? "var(--red)" : "var(--ink-2)",
                                textDecorationLine: out ? "line-through" : "none",
                                textDecorationColor: "rgb(var(--c-danger) / 0.5)",
                              }}
                            >
                              {sign(veh.observed_offset_sec)}
                              {veh.observed_offset_sec.toFixed(1)} s
                            </td>
                            <td className="px-3.5 py-2">
                              <span className="flex items-center justify-end gap-2">
                                <span className={`text-[11.5px] ${out ? "text-red" : "text-ink-3"}`}>{out ? "excluded" : "used"}</span>
                                <IncludedMark included={!out} />
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="card-footer min-h-11">
                {rec.matched_vehicles.length ? (
                  <>
                    <span className="text-[11.5px] tabular-nums text-ink-3">
                      {inliers} {inliers === 1 ? "inlier" : "inliers"} · {outliers} excluded
                    </span>
                    <SentPill tone="green">
                      Applied {sign(rec.estimated_offset_sec)}
                      {rec.estimated_offset_sec.toFixed(2)} s
                    </SentPill>
                  </>
                ) : (
                  <span className="text-[11.5px] text-ink-3">Reference clock · no correction fitted</span>
                )}
              </div>
              <div className="mono flex items-center gap-2 border-t border-line px-3.5 py-2 text-[11px] text-ink-3" title={rec.sidecar_sha256}>
                <FileLock2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">sidecar sha256 {rec.sidecar_sha256}</span>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};

import React from "react";
import { Clock3, ShieldCheck } from "lucide-react";
import type { ClockOffsetRecord } from "../types/forensic";
import { EmptyState } from "./agent/primitives";

interface DriftAnnexureViewProps {
  clockOffsets: ClockOffsetRecord[];
}

export const DriftAnnexureView: React.FC<DriftAnnexureViewProps> = ({ clockOffsets }) => {
  if (!clockOffsets.length) {
    return (
      <EmptyState
        icon={Clock3}
        title="No clock calibrations yet"
        hint="DVR drift sidecars appear here once the agent run completes Stage 6."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-lg border border-signal/30 bg-signal/10 px-3 py-2 text-[11px] text-signal">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Bit-preserving NTP-less calibration — offsets live in HMAC-SHA256 signed sidecars; raw
          seized DVR bitstreams are never touched.
        </span>
      </div>

      {clockOffsets.map((rec) => (
        <div key={rec.offset_id} className="agent-card overflow-hidden !shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/20 px-3 py-2">
            <div className="flex items-center gap-2">
              <Clock3 className="h-3.5 w-3.5 text-info" />
              <span className="font-forensic-mono text-[12px] font-bold text-ink0">
                {rec.camera_id}
              </span>
              <span className="agent-pill agent-pill-hold">
                Δ {rec.estimated_offset_sec >= 0 ? "+" : ""}
                {rec.estimated_offset_sec.toFixed(2)}s
              </span>
            </div>
            <div className="font-forensic-mono text-[10px] text-ink2">
              MAE {rec.residual_mae_sec.toFixed(3)}s · {rec.inlier_pair_count} inliers ·{" "}
              {rec.solver_method}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="agent-table">
              <thead>
                <tr>
                  <th>Plate</th>
                  <th>DVR OSD</th>
                  <th>UTC anchor</th>
                  <th>Offset</th>
                  <th>RANSAC</th>
                </tr>
              </thead>
              <tbody>
                {rec.matched_vehicles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-ink2">
                      Zero shared background vehicles (reference / manual anchor camera).
                    </td>
                  </tr>
                ) : (
                  rec.matched_vehicles.map((veh, idx) => (
                    <tr key={`${veh.plate_number}-${idx}`}>
                      <td className="font-forensic-mono font-semibold text-ink0">
                        {veh.plate_number}
                      </td>
                      <td className="font-forensic-mono text-[11px] text-ink1">
                        {veh.camera_raw_osd_utc}
                      </td>
                      <td className="font-forensic-mono text-[11px] text-ink1">{veh.anchor_utc}</td>
                      <td className="font-forensic-mono text-ink0">
                        {veh.observed_offset_sec >= 0 ? "+" : ""}
                        {veh.observed_offset_sec.toFixed(1)}s
                      </td>
                      <td>
                        {veh.is_inlier ? (
                          <span className="agent-pill agent-pill-signal !py-0">inlier</span>
                        ) : (
                          <span className="agent-pill agent-pill-reject !py-0">outlier</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div
            className="font-forensic-mono truncate border-t border-white/10 px-3 py-1.5 text-[10px] text-ink2"
            title={rec.sidecar_sha256}
          >
            sidecar {rec.sidecar_sha256?.slice(0, 24)}…
          </div>
        </div>
      ))}
    </div>
  );
};

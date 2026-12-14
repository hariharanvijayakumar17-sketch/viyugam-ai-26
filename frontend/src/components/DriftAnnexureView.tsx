import React from "react";
import { Clock3, FileLock2, ShieldCheck } from "lucide-react";
import type { ClockOffsetRecord } from "../types/forensic";
import { Banner, EmptyState, Stat } from "./agent/primitives";

interface DriftAnnexureViewProps {
  clockOffsets: ClockOffsetRecord[];
}

const sign = (n: number) => (n >= 0 ? "+" : "");

export const DriftAnnexureView: React.FC<DriftAnnexureViewProps> = ({ clockOffsets }) => {
  if (!clockOffsets.length) {
    return (
      <div className="card">
        <EmptyState
          icon={Clock3}
          title="No clock calibrations yet"
          hint="DVR drift sidecars appear here once the agent completes Stage 6."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Banner tone="ok" icon={ShieldCheck} title="Bit-preserving calibration">
        Offsets live in HMAC-SHA256 signed sidecars. Raw seized DVR bitstreams are never modified.
      </Banner>

      {clockOffsets.map((rec, i) => {
        const inliers = rec.matched_vehicles.filter((v) => v.is_inlier).length;
        return (
          <section
            key={rec.offset_id}
            className="card animate-enter overflow-hidden"
            style={{ "--i": i } as React.CSSProperties}
            aria-label={`Clock calibration for ${rec.camera_id}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-surface2">
                  <Clock3 className="h-4 w-4 text-info" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="mono truncate text-sm font-medium">{rec.camera_id}</h3>
                  <p className="truncate text-xs text-ink2">{rec.solver_method}</p>
                </div>
              </div>
              <span className="mono text-xl font-medium text-warn">
                {sign(rec.estimated_offset_sec)}
                {rec.estimated_offset_sec.toFixed(2)} s
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 border-b border-white/[0.06] px-4 py-3">
              <Stat label="Residual MAE" value={`${rec.residual_mae_sec.toFixed(3)} s`} />
              <Stat label="Inlier pairs" value={rec.inlier_pair_count} />
              <Stat label="Matched vehicles" value={`${inliers}/${rec.matched_vehicles.length}`} />
            </div>

            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Plate</th>
                    <th>DVR OSD</th>
                    <th>UTC anchor</th>
                    <th className="text-right">Offset</th>
                    <th>RANSAC</th>
                  </tr>
                </thead>
                <tbody>
                  {rec.matched_vehicles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-sm text-ink2">
                        No shared background vehicles. This is the reference or manual-anchor camera.
                      </td>
                    </tr>
                  ) : (
                    rec.matched_vehicles.map((veh, idx) => (
                      <tr key={`${veh.plate_number}-${idx}`}>
                        <td className="mono whitespace-nowrap text-sm font-medium">{veh.plate_number}</td>
                        <td className="mono whitespace-nowrap text-xs text-ink1">{veh.camera_raw_osd_utc}</td>
                        <td className="mono whitespace-nowrap text-xs text-ink1">{veh.anchor_utc}</td>
                        <td className="mono whitespace-nowrap text-right text-xs">
                          {sign(veh.observed_offset_sec)}
                          {veh.observed_offset_sec.toFixed(1)} s
                        </td>
                        <td>
                          {veh.is_inlier ? (
                            <span className="badge badge-ok h-5 px-2 text-2xs">Inlier</span>
                          ) : (
                            <span className="badge badge-danger h-5 px-2 text-2xs">Outlier</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div
              className="mono flex items-center gap-2 border-t border-white/[0.06] px-4 py-2.5 text-xs text-ink2"
              title={rec.sidecar_sha256}
            >
              <FileLock2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">sidecar sha256 {rec.sidecar_sha256}</span>
            </div>
          </section>
        );
      })}
    </div>
  );
};

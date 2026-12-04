import React from "react";
import { Clock, ShieldCheck } from "lucide-react";
import type { ClockOffsetRecord } from "../types/forensic";

interface DriftAnnexureViewProps {
  clockOffsets: ClockOffsetRecord[];
}

export const DriftAnnexureView: React.FC<DriftAnnexureViewProps> = ({
  clockOffsets,
}) => {
  if (!clockOffsets.length) {
    return (
      <div className="forensic-card p-4 text-[12px] text-[#4B5563]">
        No DVR clock calibration sidecars have been computed for this case yet.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded border border-[#166534]/30 bg-[#DCFCE7] px-3 py-2 text-[11px] font-medium text-[#166534]">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>
          Bit-Preserving NTP-Less Calibration: Offsets are stored strictly in HMAC-SHA256 signed JSON sidecars; raw seized DVR bitstreams remain untouched.
        </span>
      </div>

      {clockOffsets.map((rec) => (
        <div key={rec.offset_id} className="forensic-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[#0F4C81]" />
              <span className="font-forensic-mono text-[12px] font-bold text-[#111827]">
                {rec.camera_id}
              </span>
              <span className="font-forensic-mono rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                Δ {rec.estimated_offset_sec >= 0 ? "+" : ""}
                {rec.estimated_offset_sec.toFixed(2)} s
              </span>
            </div>
            <div className="font-forensic-mono text-[11px] text-[#4B5563]">
              MAE: {rec.residual_mae_sec.toFixed(3)} s · Inliers: {rec.inlier_pair_count} · {rec.solver_method}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[#D5DCE4] bg-[#FFFFFF] text-[#4B5563]">
                  <th className="px-2.5 py-1.5 font-semibold">Background Plate</th>
                  <th className="px-2.5 py-1.5 font-semibold">DVR Raw OSD</th>
                  <th className="px-2.5 py-1.5 font-semibold">UTC Toll Anchor</th>
                  <th className="px-2.5 py-1.5 font-semibold">Obs. Offset</th>
                  <th className="px-2.5 py-1.5 font-semibold">RANSAC</th>
                </tr>
              </thead>
              <tbody>
                {rec.matched_vehicles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-2.5 py-2 text-[#4B5563]">
                      Zero shared background vehicles (reference / manual anchor camera).
                    </td>
                  </tr>
                ) : (
                  rec.matched_vehicles.map((veh, idx) => (
                    <tr key={`${veh.plate_number}-${idx}`} className="border-b border-[#D5DCE4]/60">
                      <td className="font-forensic-mono px-2.5 py-1.5 font-semibold text-[#111827]">
                        {veh.plate_number}
                      </td>
                      <td className="font-forensic-mono px-2.5 py-1.5 text-[#4B5563]">
                        {veh.camera_raw_osd_utc}
                      </td>
                      <td className="font-forensic-mono px-2.5 py-1.5 text-[#4B5563]">
                        {veh.anchor_utc}
                      </td>
                      <td className="font-forensic-mono px-2.5 py-1.5 text-[#111827]">
                        {veh.observed_offset_sec >= 0 ? "+" : ""}
                        {veh.observed_offset_sec.toFixed(1)} s
                      </td>
                      <td className="px-2.5 py-1.5">
                        {veh.is_inlier ? (
                          <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 text-[10px] font-semibold text-[#166534]">
                            INLIER
                          </span>
                        ) : (
                          <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                            OUTLIER REJECTED
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
};

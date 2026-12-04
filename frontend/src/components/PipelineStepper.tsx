import React from "react";
import { CheckCircle2, Clock, AlertCircle, Circle } from "lucide-react";
import type { PipelineStageState } from "../types/forensic";

interface PipelineStepperProps {
  stages: PipelineStageState[];
}

export const PipelineStepper: React.FC<PipelineStepperProps> = ({ stages }) => {
  if (!stages.length) return null;

  return (
    <div className="w-full border-b border-[#D5DCE4] bg-[#FFFFFF] px-4 py-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        {stages.map((st) => {
          const isDone = st.status === "COMPLETED";
          const isFailed = st.status === "FAILED";
          const isRunning = st.status === "RUNNING";

          const borderClass = isDone
            ? "border-[#166534]/30 bg-[#F8FAFC]"
            : isFailed
            ? "border-[#991B1B]/40 bg-[#FEE2E2]"
            : isRunning
            ? "border-[#0F4C81] bg-[#FFFFFF]"
            : "border-[#D5DCE4] bg-[#FFFFFF]";

          return (
            <div
              key={st.stage_num}
              className={`flex flex-col justify-between rounded border px-2.5 py-1.5 ${borderClass}`}
              title={st.detail || st.label}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-forensic-mono text-[10px] font-semibold text-[#4B5563]">
                  S{st.stage_num}
                </span>
                {isDone && <CheckCircle2 className="h-3.5 w-3.5 text-[#166534]" />}
                {isFailed && <AlertCircle className="h-3.5 w-3.5 text-[#991B1B]" />}
                {isRunning && <Clock className="h-3.5 w-3.5 text-[#0F4C81]" />}
                {!isDone && !isFailed && !isRunning && (
                  <Circle className="h-3.5 w-3.5 text-[#94A3B8]" />
                )}
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold text-[#111827]">
                {st.label}
              </div>
              <div className="font-forensic-mono mt-0.5 text-[10px] text-[#4B5563]">
                {st.elapsed_ms > 0 ? `${st.elapsed_ms.toFixed(0)} ms` : st.status}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

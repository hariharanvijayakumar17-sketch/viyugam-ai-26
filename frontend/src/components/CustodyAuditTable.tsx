import React, { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditEvent, MediaClip } from "../types/forensic";

interface CustodyAuditTableProps {
  clips: MediaClip[];
  events: AuditEvent[];
  chainVerification: { valid: boolean; checked_count: number; chain_head_hash?: string } | null;
}

const colHelper = createColumnHelper<AuditEvent>();

export const CustodyAuditTable: React.FC<CustodyAuditTableProps> = ({
  clips,
  events,
  chainVerification,
}) => {
  const [sorting, setSorting] = useState<SortingState>([{ id: "audit_id", desc: true }]);

  const columns = useMemo(
    () => [
      colHelper.accessor("audit_id", {
        header: "Seq",
        cell: (info) => <span className="font-forensic-mono">{info.getValue()}</span>,
      }),
      colHelper.accessor("actor_badge_id", {
        header: "Officer Badge",
        cell: (info) => (
          <span className="font-forensic-mono font-semibold text-[#111827]">
            {info.getValue()}
          </span>
        ),
      }),
      colHelper.accessor("action_type", {
        header: "Action",
        cell: (info) => (
          <span className="font-forensic-mono text-[11px] text-[#0F4C81]">
            {info.getValue()}
          </span>
        ),
      }),
      colHelper.accessor("target_entity_id", {
        header: "Target",
        cell: (info) => (
          <span className="font-forensic-mono text-[11px] text-[#4B5563]">
            {info.getValue()}
          </span>
        ),
      }),
      colHelper.accessor("entry_hash", {
        header: "Chain Hash (SHA-256)",
        cell: (info) => (
          <span className="font-forensic-mono text-[10px] text-[#4B5563]" title={info.getValue()}>
            {info.getValue().slice(0, 14)}…
          </span>
        ),
      }),
    ],
    []
  );

  const table = useReactTable({
    data: events,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-3">
      {/* Hash Chain Integrity Banner */}
      {chainVerification && (
        <div
          className={`flex items-center justify-between rounded border px-3 py-2 text-[11px] font-semibold ${
            chainVerification.valid
              ? "border-[#166534]/30 bg-[#DCFCE7] text-[#166534]"
              : "border-[#991B1B]/40 bg-[#FEE2E2] text-[#991B1B]"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {chainVerification.valid ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
            {chainVerification.valid
              ? `APPEND-ONLY AUDIT CHAIN VERIFIED (${chainVerification.checked_count} entries)`
              : "AUDIT CHAIN TAMPER MISMATCH DETECTED"}
          </span>
          {chainVerification.chain_head_hash && (
            <span className="font-forensic-mono text-[10px]">
              HEAD: {chainVerification.chain_head_hash.slice(0, 12)}…
            </span>
          )}
        </div>
      )}

      {/* Per-Clip SHA-256 Evidence Ledger */}
      <div className="forensic-card overflow-hidden">
        <div className="border-b border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
          Ingested Media Clips (Read-Only SHA-256 Ledger)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-[#D5DCE4] text-[#4B5563]">
                <th className="px-2.5 py-1.5 font-semibold">Camera</th>
                <th className="px-2.5 py-1.5 font-semibold">File</th>
                <th className="px-2.5 py-1.5 font-semibold">SHA-256 Digest</th>
              </tr>
            </thead>
            <tbody>
              {clips.map((c) => (
                <tr key={c.clip_id} className="border-b border-[#D5DCE4]/60">
                  <td className="font-forensic-mono px-2.5 py-1.5 font-semibold text-[#111827]">
                    {c.camera_id}
                  </td>
                  <td className="font-forensic-mono px-2.5 py-1.5 text-[#4B5563]">
                    {c.file_name}
                  </td>
                  <td
                    className="font-forensic-mono px-2.5 py-1.5 text-[10px] text-[#166534]"
                    title={c.sha256_hex}
                  >
                    {c.sha256_hex.slice(0, 20)}…{c.sha256_hex.slice(-6)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sortable TanStack Table of Officer Decisions */}
      <div className="forensic-card overflow-hidden">
        <div className="border-b border-[#D5DCE4] bg-[#F8FAFC] px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
          Officer Adjudication &amp; Custody Audit Log
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-[#D5DCE4] bg-[#FFFFFF] text-[#4B5563]">
                  {hg.headers.map((header) => (
                    <th key={header.id} className="px-2.5 py-1.5 font-semibold">
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="flex items-center gap-1 hover:text-[#111827]"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="border-b border-[#D5DCE4]/60 hover:bg-[#F8FAFC]">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-2.5 py-1.5">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

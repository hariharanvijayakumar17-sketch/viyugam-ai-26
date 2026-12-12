import React, { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowUpDown, Film, ScrollText, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditEvent, MediaClip } from "../types/forensic";
import { SectionHeader } from "./agent/primitives";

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
        header: "Officer",
        cell: (info) => (
          <span className="font-forensic-mono font-semibold text-ink0">{info.getValue()}</span>
        ),
      }),
      colHelper.accessor("action_type", {
        header: "Action",
        cell: (info) => {
          const v = info.getValue();
          const tone = v.includes("ACCEPT")
            ? "agent-pill-signal"
            : v.includes("REJECT")
            ? "agent-pill-reject"
            : v.includes("FLAG")
            ? "agent-pill-hold"
            : "agent-pill-info";
          return (
            <span className={`agent-pill ${tone} !py-0`}>
              <span className="font-forensic-mono text-[10px]">{v}</span>
            </span>
          );
        },
      }),
      colHelper.accessor("target_entity_id", {
        header: "Target",
        cell: (info) => (
          <span className="font-forensic-mono max-w-[140px] truncate text-[11px] text-ink1">
            {info.getValue()}
          </span>
        ),
      }),
      colHelper.accessor("entry_hash", {
        header: "Chain hash",
        cell: (info) => (
          <span
            className="font-forensic-mono text-[10px] text-ink2"
            title={info.getValue()}
          >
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
      {chainVerification && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] font-semibold ${
            chainVerification.valid
              ? "border-signal/30 bg-signal/10 text-signal"
              : "border-reject/40 bg-reject/10 text-reject"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {chainVerification.valid ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
            {chainVerification.valid
              ? `Audit chain verified · ${chainVerification.checked_count} entries`
              : "Audit chain tamper mismatch detected"}
          </span>
          {chainVerification.chain_head_hash && (
            <span className="font-forensic-mono text-[10px] opacity-80">
              head {chainVerification.chain_head_hash.slice(0, 12)}…
            </span>
          )}
        </div>
      )}

      {/* Media ledger */}
      <div className="agent-card overflow-hidden !shadow-none">
        <div className="border-b border-white/10 px-3 py-2">
          <SectionHeader icon={Film} title={`Media ledger · ${clips.length} clips`} />
        </div>
        <div className="overflow-x-auto">
          <table className="agent-table">
            <thead>
              <tr>
                <th>Camera</th>
                <th>File</th>
                <th>SHA-256</th>
              </tr>
            </thead>
            <tbody>
              {clips.map((c) => (
                <tr key={c.clip_id}>
                  <td className="font-forensic-mono font-semibold text-ink0">{c.camera_id}</td>
                  <td className="font-forensic-mono text-ink1">{c.file_name}</td>
                  <td className="font-forensic-mono text-[10px] text-signal" title={c.sha256_hex}>
                    {c.sha256_hex.slice(0, 18)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit records grid */}
      <div className="agent-card overflow-hidden !shadow-none">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
          <SectionHeader icon={ScrollText} title={`Audit records · ${events.length}`} />
          <ArrowUpDown className="h-3.5 w-3.5 text-ink2" />
        </div>
        <div className="max-h-[300px] overflow-auto">
          <table className="agent-table">
            <thead className="sticky top-0 bg-raise">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => (
                    <th
                      key={h.id}
                      onClick={h.column.getToggleSortingHandler()}
                      className="cursor-pointer select-none"
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {h.column.getIsSorted() === "asc"
                        ? " ↑"
                        : h.column.getIsSorted() === "desc"
                        ? " ↓"
                        : ""}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {events.length === 0 && (
            <div className="px-3 py-4 text-[12px] text-ink2">
              No audit events recorded for this case yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

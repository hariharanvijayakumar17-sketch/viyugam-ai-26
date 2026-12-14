import React, { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown, Film, ScrollText, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AuditEvent, MediaClip } from "../types/forensic";
import { Banner, EmptyState } from "./agent/primitives";

interface CustodyAuditTableProps {
  clips: MediaClip[];
  events: AuditEvent[];
  chainVerification: { valid: boolean; checked_count: number; chain_head_hash?: string } | null;
}

const colHelper = createColumnHelper<AuditEvent>();

function actionTone(v: string) {
  if (v.includes("ACCEPT")) return "badge-ok";
  if (v.includes("REJECT")) return "badge-danger";
  if (v.includes("FLAG")) return "badge-warn";
  if (v.includes("EXPORT") || v.includes("DOSSIER")) return "badge-accent";
  return "";
}

function fmtBytes(n: number) {
  if (n >= 1 << 20) return `${(n / (1 << 20)).toFixed(1)} MB`;
  if (n >= 1 << 10) return `${(n / (1 << 10)).toFixed(0)} KB`;
  return `${n} B`;
}

export const CustodyAuditTable: React.FC<CustodyAuditTableProps> = ({ clips, events, chainVerification }) => {
  const [sorting, setSorting] = useState<SortingState>([{ id: "audit_id", desc: true }]);

  const columns = useMemo(
    () => [
      colHelper.accessor("audit_id", {
        header: "Seq",
        cell: (info) => <span className="mono text-xs text-ink2">#{info.getValue()}</span>,
      }),
      colHelper.accessor("created_at", {
        header: "Time",
        cell: (info) => <span className="mono whitespace-nowrap text-xs text-ink1">{info.getValue()}</span>,
      }),
      colHelper.accessor("actor_badge_id", {
        header: "Officer",
        cell: (info) => (
          <span className="whitespace-nowrap">
            <span className="mono text-sm text-ink0">{info.getValue()}</span>
            <span className="ml-1.5 text-xs text-ink2">{info.row.original.actor_role}</span>
          </span>
        ),
      }),
      colHelper.accessor("action_type", {
        header: "Action",
        cell: (info) => (
          <span className={`badge mono h-5 px-2 text-2xs ${actionTone(info.getValue())}`}>{info.getValue()}</span>
        ),
      }),
      colHelper.accessor("target_entity_id", {
        header: "Target",
        cell: (info) => (
          <span className="mono block max-w-[180px] truncate text-xs text-ink1" title={info.getValue()}>
            {info.getValue()}
          </span>
        ),
      }),
      colHelper.accessor("entry_hash", {
        header: "Chain hash",
        enableSorting: false,
        cell: (info) => (
          <span className="mono text-xs text-ink2" title={info.getValue()}>
            {info.getValue().slice(0, 12)}…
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
    <div className="space-y-4">
      {chainVerification &&
        (chainVerification.valid ? (
          <Banner tone="ok" icon={ShieldCheck} title={`Audit chain verified · ${chainVerification.checked_count} entries`}>
            {chainVerification.chain_head_hash && (
              <span className="mono break-all text-xs">head {chainVerification.chain_head_hash}</span>
            )}
          </Banner>
        ) : (
          <Banner tone="danger" icon={ShieldAlert} role="alert" title="Audit chain mismatch detected">
            One or more ledger entries do not hash to their successor. Treat this case as tampered and escalate.
          </Banner>
        ))}

      <section className="card overflow-hidden" aria-labelledby="media-title">
        <div className="card-header">
          <div>
            <h3 id="media-title" className="text-sm font-semibold">
              Media ledger
            </h3>
            <p className="text-xs text-ink2">
              {clips.length} clip{clips.length === 1 ? "" : "s"} · SHA-256 recorded at ingest
            </p>
          </div>
          <Film className="h-4 w-4 text-ink2" aria-hidden="true" />
        </div>
        {clips.length === 0 ? (
          <EmptyState icon={Film} title="No media ingested" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Camera</th>
                  <th>File</th>
                  <th className="text-right">Size</th>
                  <th>SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {clips.map((c) => (
                  <tr key={c.clip_id}>
                    <td className="mono whitespace-nowrap text-sm">{c.camera_id}</td>
                    <td className="mono whitespace-nowrap text-xs text-ink1">{c.file_name}</td>
                    <td className="mono whitespace-nowrap text-right text-xs text-ink1">{fmtBytes(c.file_size_bytes)}</td>
                    <td className="mono text-xs text-ok" title={c.sha256_hex}>
                      {c.sha256_hex.slice(0, 16)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden" aria-labelledby="audit-title">
        <div className="card-header">
          <div>
            <h3 id="audit-title" className="text-sm font-semibold">
              Audit records
            </h3>
            <p className="text-xs text-ink2">Append-only · each entry hashes its predecessor</p>
          </div>
          <ScrollText className="h-4 w-4 text-ink2" aria-hidden="true" />
        </div>
        {events.length === 0 ? (
          <EmptyState icon={ScrollText} title="No audit events yet" />
        ) : (
          <div className="max-h-[560px] overflow-auto">
            <table className="table">
              <thead className="sticky top-0 z-10">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => {
                      const sorted = h.column.getIsSorted();
                      const canSort = h.column.getCanSort();
                      return (
                        <th
                          key={h.id}
                          aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : canSort ? "none" : undefined}
                        >
                          {canSort ? (
                            <button
                              type="button"
                              onClick={h.column.getToggleSortingHandler()}
                              className="-mx-1 inline-flex items-center gap-1 rounded px-1 transition-colors duration-fast hover:text-ink0"
                            >
                              {flexRender(h.column.columnDef.header, h.getContext())}
                              {sorted === "asc" ? (
                                <ArrowUp className="h-3 w-3" aria-hidden="true" />
                              ) : sorted === "desc" ? (
                                <ArrowDown className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <ChevronsUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                              )}
                            </button>
                          ) : (
                            flexRender(h.column.columnDef.header, h.getContext())
                          )}
                        </th>
                      );
                    })}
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
          </div>
        )}
      </section>
    </div>
  );
};

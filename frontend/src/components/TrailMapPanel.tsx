import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, Car, Gauge, MapPin, Route, Timer } from "lucide-react";
import type { GisPayload } from "../types/forensic";
import { Banner, EmptyState, Stat } from "./agent/primitives";
import { AllocationCard, BarsCard, InsightCards, Mono, type InsightPage } from "./beautiful/InsightCards";

interface TrailMapPanelProps {
  gis: GisPayload | null;
  selectedCameraId?: string;
  /** compact = side panel in review; full = dedicated GIS view */
  variant?: "compact" | "full";
}

const DARK_GRID_TILE =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#E5E5E0"/><path d="M0 0H256M0 64H256M0 128H256M0 192H256M0 0V256M64 0V256M128 0V256M192 0V256" stroke="rgba(0,0,0,0.06)" stroke-width="1"/></svg>`
  );

const ACCENT = "#3D9AFF";
const WARN = "#F09A2F";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function fmtSpan(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}m ${s}s` : `${s}s`;
}

const SEG_COLORS = ["bg-accent", "bg-orange", "bg-green", "bg-[#8b5cf6]", "bg-line-strong", "bg-red"];
const short = (id: string) => id.replace(/_/g, " ").replace(/\s+/g, " ").slice(0, 14);

function buildInsights(gis: GisPayload): InsightPage[] {
  const pages: InsightPage[] = [];
  const legs = gis.legs;
  const fastest = legs.reduce((a, l) => (l.implied_speed_kmh > a.implied_speed_kmh ? l : a), legs[0]);
  const flagged = legs.filter((l) => l.speed_anomaly_flag);
  pages.push({
    key: "speed",
    prose: flagged.length ? (
      <>
        Leg <Mono>{`${fastest.from_node} → ${fastest.to_node}`}</Mono> implies <Mono tone="red">{`${fastest.implied_speed_kmh.toFixed(1)} km/h`}</Mono>.{" "}
        {flagged.length} leg{flagged.length === 1 ? " is" : "s are"} flagged as physically implausible.
      </>
    ) : (
      <>
        All {legs.length} legs are plausible. The fastest, <Mono>{`${fastest.from_node} → ${fastest.to_node}`}</Mono>, implies{" "}
        <Mono tone="green">{`${fastest.implied_speed_kmh.toFixed(0)} km/h`}</Mono>.
      </>
    ),
    card: (
      <BarsCard
        heading="Implied speed per leg"
        values={legs.map((l) => ({ label: `${short(l.from_node)} → ${short(l.to_node)}`, value: l.implied_speed_kmh, flag: l.speed_anomaly_flag }))}
        format={(v) => `${v.toFixed(1)} km/h`}
      />
    ),
  });

  const dwellNodes = gis.timeline_ist.filter((n) => n.dwell_sec > 0);
  if (dwellNodes.length) {
    const top = dwellNodes.reduce((a, n) => (n.dwell_sec > a.dwell_sec ? n : a), dwellNodes[0]);
    pages.push({
      key: "dwell",
      prose: (
        <>
          The subject lingered longest at <span className="font-medium text-ink">{top.label.replace(" [SYNTHETIC DEMO]", "")}</span>:{" "}
          <Mono>{fmtSpan(top.dwell_sec)}</Mono> of <Mono>{fmtSpan(gis.summary.total_dwell_sec)}</Mono> total dwell.
        </>
      ),
      card: (
        <AllocationCard
          heading="Dwell time by node"
          segments={dwellNodes.map((n, i) => ({ name: short(n.node_id), value: n.dwell_sec, display: fmtSpan(n.dwell_sec), cls: SEG_COLORS[i % SEG_COLORS.length] }))}
          note={(seg) => (
            <>
              <span className="font-medium text-ink-2">{seg.name}</span> holds {seg.pct.toFixed(1)}% of the dwell along the corridor. Select a segment to
              inspect another node without moving the card.
            </>
          )}
        />
      ),
    });
  }

  const offsets = gis.timeline_ist.filter((n) => n.node_type === "CCTV_CAMERA");
  if (offsets.length) {
    const worst = offsets.reduce((a, n) => (Math.abs(n.applied_offset_sec) > Math.abs(a.applied_offset_sec) ? n : a), offsets[0]);
    pages.push({
      key: "drift",
      prose: (
        <>
          <Mono>{worst.node_id}</Mono> ran <Mono tone="red">{`${worst.applied_offset_sec >= 0 ? "+" : ""}${worst.applied_offset_sec.toFixed(1)} s`}</Mono> off
          IST before calibration, the widest drift on this route.
        </>
      ),
      card: (
        <BarsCard
          heading="Clock correction per camera"
          values={offsets.map((n) => ({ label: n.node_id, value: Math.abs(n.applied_offset_sec), flag: Math.abs(n.applied_offset_sec) >= 300 }))}
          format={(v) => `${v.toFixed(1)} s`}
        />
      ),
    });
  }
  return pages;
}

/**
 * Offline corridor map. The Leaflet map is created once and only its layers
 * are swapped when data or selection changes — re-creating it on every lead
 * change was what threw "_leaflet_pos" errors mid-animation.
 */
export const TrailMapPanel: React.FC<TrailMapPanelProps> = ({ gis, selectedCameraId, variant = "compact" }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  // Create the map exactly once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [10.824, 78.7045],
      zoom: 12,
      attributionControl: false,
      zoomAnimation: true,
      keyboard: true,
    });
    // STRICTLY LOCAL OFFLINE TILES — zero external tile fetches.
    L.tileLayer("/tiles/{z}/{x}/{y}.png", {
      minZoom: 10,
      maxZoom: 16,
      minNativeZoom: 11,
      maxNativeZoom: 13,
      errorTileUrl: DARK_GRID_TILE,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // Keep tiles correct when the container resizes (tabs, sidebar collapse).
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.stop();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  // Rebuild route layers when the GIS payload changes.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    markersRef.current.clear();
    if (!gis || gis.timeline_ist.length === 0) return;

    const coords: [number, number][] = gis.timeline_ist.map((n) => [n.latitude, n.longitude]);
    if (coords.length >= 2) {
      L.polyline(coords, { color: ACCENT, weight: 6, opacity: 0.18 }).addTo(layer);
      L.polyline(coords, { color: ACCENT, weight: 2.5, dashArray: "6 6", opacity: 0.95 }).addTo(layer);
    }

    gis.timeline_ist.forEach((node, idx) => {
      const isToll = node.node_type === "FASTAG_TOLL_PLAZA";
      const m = L.circleMarker([node.latitude, node.longitude], {
        radius: 7,
        color: isToll ? WARN : ACCENT,
        weight: 2,
        fillColor: "#131317",
        fillOpacity: 1,
      })
        .bindTooltip(`#${idx + 1} ${escapeHtml(node.label)}`, { direction: "top", offset: [0, -6] })
        .bindPopup(
          `<div style="min-width:180px">` +
            `<div style="font-weight:600">#${idx + 1} ${escapeHtml(node.node_id)}</div>` +
            `<div style="color:#A8A8B2;margin-top:2px">${escapeHtml(node.label)}</div>` +
            `<div style="font-family:'JetBrains Mono Variable',monospace;font-size:12px;margin-top:8px">` +
            `IST ${escapeHtml(node.calibrated_ist_ts)}<br/>Δ ${node.applied_offset_sec >= 0 ? "+" : ""}${node.applied_offset_sec.toFixed(1)} s` +
            `${node.plate_validated ? `<br/>Plate ${escapeHtml(node.plate_validated)}` : ""}</div></div>`
        )
        .addTo(layer);
      markersRef.current.set(node.node_id, m);
    });

    if (coords.length >= 2) map.fitBounds(L.latLngBounds(coords), { padding: [28, 28], animate: false });
    else map.setView(coords[0], 13, { animate: false });
  }, [gis]);

  // Highlight the selected camera without rebuilding the map.
  useEffect(() => {
    markersRef.current.forEach((m, id) => {
      const selected = id === selectedCameraId;
      const isToll = (m.options.color ?? "") === WARN;
      m.setStyle({ fillColor: selected ? (isToll ? WARN : ACCENT) : "#131317", weight: selected ? 3 : 2 });
      m.setRadius(selected ? 9 : 7);
      if (selected) m.bringToFront();
    });
  }, [selectedCameraId, gis]);

  const full = variant === "full";

  return (
    <div className={full ? "grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]" : "flex flex-col gap-4"}>
      <div className="flex min-w-0 flex-col gap-4">
        <section className="card overflow-hidden" aria-label="Offline corridor map">
          <div className="card-header">
            <div>
              <h3 className="text-sm font-semibold">Corridor map</h3>
              <p className="text-xs text-ink2">Local tiles only · no network</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-ink2">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-accent" aria-hidden="true" /> CCTV
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border-2 border-warn" aria-hidden="true" /> FASTag
              </span>
            </div>
          </div>
          <div ref={containerRef} className={`w-full ${full ? "h-[420px] lg:h-[520px]" : "h-[260px]"}`} />
          {gis && (
            <div className="grid grid-cols-2 gap-4 border-t border-line px-4 py-3 sm:grid-cols-4">
              <Stat label="Nodes" value={gis.summary.node_count} />
              <Stat label="Distance" value={`${gis.summary.total_distance_km.toFixed(2)} km`} />
              <Stat label="Span" value={fmtSpan(gis.summary.total_span_sec)} />
              <Stat
                label="Anomalies"
                value={gis.summary.anomaly_count}
                tone={gis.summary.anomaly_count ? "text-danger" : "text-ink0"}
              />
            </div>
          )}
        </section>

        {gis && gis.anomaly_flags.length > 0 && (
          <Banner tone="danger" icon={AlertTriangle} title="Impossible-speed anomaly flagged">
            <ul className="mono mt-1 space-y-1 text-xs">
              {gis.anomaly_flags.map((f, i) => (
                <li key={i} className="break-words">
                  {f.leg} · {f.implied_speed_kmh} km/h · {f.reason}
                </li>
              ))}
            </ul>
          </Banner>
        )}

        {full && gis && gis.legs.length > 0 && (
          <section className="card overflow-hidden" aria-label="Route legs">
            <div className="card-header">
              <h3 className="text-sm font-semibold">Route legs</h3>
              <Gauge className="h-4 w-4 text-ink2" aria-hidden="true" />
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>From → to</th>
                    <th className="text-right">Distance</th>
                    <th className="text-right">Elapsed</th>
                    <th className="text-right">Speed</th>
                  </tr>
                </thead>
                <tbody>
                  {gis.legs.map((leg, i) => (
                    <tr key={i}>
                      <td className="mono text-xs text-ink1">
                        {leg.from_node} <span className="text-ink3">→</span> {leg.to_node}
                      </td>
                      <td className="mono text-right text-xs">{leg.distance_km.toFixed(2)} km</td>
                      <td className="mono text-right text-xs">{fmtSpan(leg.elapsed_sec)}</td>
                      <td className="text-right">
                        <span className={`mono text-xs ${leg.speed_anomaly_flag ? "text-danger" : "text-ink0"}`}>
                          {leg.implied_speed_kmh.toFixed(1)} km/h
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-6">
      {full && gis && gis.legs.length > 0 && (
        <div className="card p-4">
          <InsightCards title="Corridor insights" pages={buildInsights(gis)} />
        </div>
      )}
      <section className="card" aria-labelledby="timeline-title">
        <div className="card-header">
          <div>
            <h3 id="timeline-title" className="text-sm font-semibold">
              Calibrated IST timeline
            </h3>
            <p className="text-xs text-ink2">DVR clocks corrected to FASTag anchors</p>
          </div>
          <Route className="h-4 w-4 text-ink2" aria-hidden="true" />
        </div>
        {!gis || gis.timeline_ist.length === 0 ? (
          <EmptyState icon={MapPin} title="No timeline yet" hint="Nodes appear once the agent completes Stage 7." />
        ) : (
          <ol className={`p-4 ${full ? "" : "max-h-[420px] overflow-y-auto"}`}>
            {gis.timeline_ist.map((node, idx) => {
              const isToll = node.node_type === "FASTAG_TOLL_PLAZA";
              const selected = node.node_id === selectedCameraId;
              const last = idx === gis.timeline_ist.length - 1;
              return (
                <li key={`${node.node_id}-${idx}`} className="relative flex gap-3 pb-4 last:pb-0">
                  {!last && <span className="absolute bottom-0 left-[11px] top-6 w-px bg-line" aria-hidden="true" />}
                  <span
                    className={`relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 bg-surface ${
                      isToll ? "border-warn" : "border-accent"
                    } ${selected ? (isToll ? "bg-warn" : "bg-accent") : ""}`}
                    aria-hidden="true"
                  >
                    {isToll ? (
                      <Car className={`h-3 w-3 ${selected ? "text-black" : "text-warn"}`} />
                    ) : (
                      <span className={`mono text-[10px] font-semibold ${selected ? "text-white" : "text-accentSoft"}`}>{idx + 1}</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="truncate text-sm font-medium text-ink0">{node.label.replace(" [SYNTHETIC DEMO]", "")}</span>
                      <span className="mono flex items-center gap-1 text-xs text-ink1">
                        <Timer className="h-3 w-3 text-ink2" aria-hidden="true" />
                        {node.calibrated_ist_ts.replace(/^\d{4}-\d{2}-\d{2}T/, "").replace("+05:30", "")}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink2">
                      <span className="mono">{node.node_id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="mono">
                        Δ {node.applied_offset_sec >= 0 ? "+" : ""}
                        {node.applied_offset_sec.toFixed(1)} s
                      </span>
                      {node.plate_validated && <span className="badge badge-ok h-5 px-2 text-2xs mono">{node.plate_validated}</span>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      </div>
    </div>
  );
};

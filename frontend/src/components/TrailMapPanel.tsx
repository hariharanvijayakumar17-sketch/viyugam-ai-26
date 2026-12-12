import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertTriangle, MapPin, Navigation, Route } from "lucide-react";
import type { GisPayload } from "../types/forensic";
import { SectionHeader } from "./agent/primitives";

interface TrailMapPanelProps {
  gis: GisPayload | null;
  selectedCameraId?: string;
}

const LIGHT_GRID_TILE =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#EFEBE3"/><path d="M0 0H256M0 64H256M0 128H256M0 192H256M0 0V256M64 0V256M128 0V256M192 0V256" stroke="rgba(27,30,36,0.12)" stroke-width="1"/></svg>`
  );

export const TrailMapPanel: React.FC<TrailMapPanelProps> = ({ gis, selectedCameraId }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const defaultCenter: [number, number] = [10.824, 78.7045];
    const map = L.map(mapContainerRef.current, {
      center: defaultCenter,
      zoom: 12,
      attributionControl: false,
    });
    mapInstanceRef.current = map;

    // STRICTLY LOCAL OFFLINE TILES ONLY — ZERO EXTERNAL TILE FETCHES
    L.tileLayer("/tiles/{z}/{x}/{y}.png", {
      minZoom: 10,
      maxZoom: 16,
      errorTileUrl: LIGHT_GRID_TILE,
    }).addTo(map);

    if (gis && gis.timeline_ist.length > 0) {
      const coords: [number, number][] = [];
      gis.timeline_ist.forEach((node, idx) => {
        const pt: [number, number] = [node.latitude, node.longitude];
        coords.push(pt);
        const isToll = node.node_type === "FASTAG_TOLL_PLAZA";
        const isSelected = node.node_id === selectedCameraId;

        L.circleMarker(pt, {
          radius: isSelected ? 9 : 7,
          color: isToll ? "#B45309" : "#574FE2",
          weight: 2,
          fillColor: isToll ? "#F5B544" : isSelected ? "#574FE2" : "#FFFFFF",
          fillOpacity: 1,
        })
          .bindPopup(
            `<div style="font-family:Inter,sans-serif;font-size:12px;color:#1B1E24;">` +
              `<strong>#${idx + 1} ${node.node_id}</strong><br/>${node.label}<br/>` +
              `<span style="font-family:monospace;">IST: ${node.calibrated_ist_ts}</span><br/>` +
              `<span style="font-family:monospace;">Drift: ${
                node.applied_offset_sec >= 0 ? "+" : ""
              }${node.applied_offset_sec.toFixed(1)} s</span>` +
              `${node.plate_validated ? `<br/><strong>Plate: ${node.plate_validated}</strong>` : ""}` +
              `</div>`
          )
          .addTo(map);
      });

      if (coords.length >= 2) {
        L.polyline(coords, { color: "#574FE2", weight: 3, dashArray: "6 4" }).addTo(map);
        map.fitBounds(L.latLngBounds(coords), { padding: [24, 24] });
      } else {
        map.setView(coords[0], 13);
      }
    }

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [gis, selectedCameraId]);

  return (
    <div className="flex flex-col gap-3">
      <div className="agent-card overflow-hidden !shadow-none">
        <div className="flex items-center justify-between border-b border-ink/10 bg-ink/[0.03] px-3 py-2">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
            <Navigation className="h-3.5 w-3.5 text-agentSoft" />
            <span>Offline corridor map · local tiles</span>
          </div>
          {gis && (
            <span className="font-forensic-mono text-[11px] text-faint">
              {gis.summary.node_count} nodes · {gis.summary.total_distance_km.toFixed(2)} km
            </span>
          )}
        </div>
        <div ref={mapContainerRef} className="h-[240px] w-full" />
      </div>

      {gis && gis.anomaly_flags.length > 0 && (
        <div className="rounded-lg border border-reject/30 bg-reject/10 p-2.5 text-[12px] text-reject">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-4 w-4" />
            <span>Impossible-speed anomaly flagged</span>
          </div>
          {gis.anomaly_flags.map((f, i) => (
            <div key={i} className="font-forensic-mono mt-1 text-[11px]">
              {f.leg}: {f.implied_speed_kmh} km/h — {f.reason}
            </div>
          ))}
        </div>
      )}

      <div className="agent-card !shadow-none p-3">
        <SectionHeader icon={Route} title="Calibrated IST timeline" />
        {!gis || gis.timeline_ist.length === 0 ? (
          <div className="text-[12px] text-faint">No geospatial timeline nodes yet.</div>
        ) : (
          <ol className="space-y-2.5 border-l-2 border-agent/30 pl-3">
            {gis.timeline_ist.map((node, idx) => (
              <li key={`${node.node_id}-${idx}`} className="relative text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 font-semibold text-ink">
                    <MapPin className="h-3 w-3 text-agentSoft" />
                    <span>
                      #{idx + 1} {node.node_id}
                    </span>
                  </span>
                  <span className="font-forensic-mono text-[11px] font-semibold text-agentSoft">
                    {node.calibrated_ist_ts}
                  </span>
                </div>
                <div className="text-[11px] text-muted">{node.label}</div>
                <div className="font-forensic-mono mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-faint">
                  <span>
                    Δ {node.applied_offset_sec >= 0 ? "+" : ""}
                    {node.applied_offset_sec.toFixed(1)}s
                  </span>
                  {node.plate_validated && (
                    <span className="agent-pill agent-pill-signal !py-0">
                      FASTag {node.plate_validated}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
};

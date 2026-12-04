"""
VIYUGAM AI — Stage 7: Offline GIS Route Reconstruction & Calibrated IST Timeline.

Builds:
- Global chronologically ordered IST (UTC+05:30) timeline across CCTV cameras
  and FASTag toll plazas
- Standard GeoJSON FeatureCollection (camera markers, toll plaza markers, and
  escape route LineString) consumed by offline Leaflet without external tiles
- Dwell duration calculations and impossible-speed corridor anomaly flags
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from backend.config import IST_UTC_OFFSET_SECONDS, ViyugamSettings, get_settings

IST = timezone(timedelta(seconds=IST_UTC_OFFSET_SECONDS))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometers between two WGS-84 coordinates."""
    r = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return round(2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a)), 3)


def _parse_iso(ts: str) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except Exception:
        return None


def build_gis_timeline_and_geojson(
    *,
    clips: list[dict[str, Any]],
    handoffs: list[dict[str, Any]],
    clock_offsets: list[dict[str, Any]],
    settings: ViyugamSettings | None = None,
) -> dict[str, Any]:
    """Assemble calibrated IST timeline, GeoJSON route, dwell metrics, and speed flags."""
    cfg = settings or get_settings()
    offsets_map = {o["camera_id"]: float(o["estimated_offset_sec"]) for o in clock_offsets}

    nodes: list[dict[str, Any]] = []
    for clip in clips:
        lat = clip.get("latitude")
        lon = clip.get("longitude")
        if lat is None or lon is None:
            continue
        raw_dt = _parse_iso(clip.get("raw_osd_start_utc", ""))
        drift = offsets_map.get(clip["camera_id"], float(clip.get("applied_offset_sec", 0.0)))
        if raw_dt:
            true_utc = raw_dt.astimezone(timezone.utc) - timedelta(seconds=drift)
            cal_ist_str = true_utc.astimezone(IST).strftime("%Y-%m-%dT%H:%M:%S+05:30")
            sort_epoch = true_utc.timestamp()
        else:
            cal_ist_str = clip.get("calibrated_start_ist", "")
            sort_epoch = 0.0

        nodes.append(
            {
                "node_id": clip["camera_id"],
                "node_type": "CCTV_CAMERA",
                "label": clip.get("camera_name") or clip["camera_id"],
                "latitude": float(lat),
                "longitude": float(lon),
                "raw_osd_ts": clip.get("raw_osd_start_utc", ""),
                "calibrated_ist_ts": cal_ist_str,
                "applied_offset_sec": drift,
                "dwell_sec": float(clip.get("duration_sec", 0.0)),
                "clip_sha256": clip.get("sha256_hex", ""),
                "_sort_epoch": sort_epoch,
            }
        )

    # Append FASTag toll plaza sightings from Stage 5 handoffs
    for h in handoffs:
        if not h.get("fastag_plaza_id") or not h.get("fastag_utc_ts"):
            continue
        toll_dt = _parse_iso(h["fastag_utc_ts"])
        cal_ist = (
            toll_dt.astimezone(IST).strftime("%Y-%m-%dT%H:%M:%S+05:30")
            if toll_dt
            else ""
        )
        # Default synthetic Samayapuram coordinates if not attached
        nodes.append(
            {
                "node_id": h["fastag_plaza_id"],
                "node_type": "FASTAG_TOLL_PLAZA",
                "label": h.get("fastag_plaza_name") or h["fastag_plaza_id"],
                "latitude": 10.8732,
                "longitude": 78.7265,
                "raw_osd_ts": h["fastag_utc_ts"],
                "calibrated_ist_ts": cal_ist,
                "applied_offset_sec": 0.0,
                "dwell_sec": float(h.get("dwell_to_departure_sec", 0.0)),
                "plate_validated": h.get("plate_validated", ""),
                "corridor_distance_km": float(h.get("corridor_distance_km", 0.0)),
                "implied_speed_kmh": float(h.get("implied_speed_kmh", 0.0)),
                "speed_anomaly_flag": bool(h.get("speed_anomaly_flag", False)),
                "_sort_epoch": toll_dt.timestamp() if toll_dt else float("inf"),
            }
        )

    nodes.sort(key=lambda n: n["_sort_epoch"])

    # Compute leg-to-leg distances, speeds, and anomaly flags
    legs: list[dict[str, Any]] = []
    anomaly_flags: list[dict[str, Any]] = []
    total_distance_km = 0.0

    for idx in range(1, len(nodes)):
        prev = nodes[idx - 1]
        curr = nodes[idx]
        dist_km = haversine_km(
            prev["latitude"], prev["longitude"], curr["latitude"], curr["longitude"]
        )
        total_distance_km += dist_km
        dt_sec = curr["_sort_epoch"] - prev["_sort_epoch"]
        speed_kmh = round(dist_km / (dt_sec / 3600.0), 2) if dt_sec > 0 else 999.9
        is_anomaly = (
            dt_sec <= 0
            or speed_kmh > cfg.max_corridor_speed_kmh
            or bool(curr.get("speed_anomaly_flag", False))
        )
        leg = {
            "from_node": prev["node_id"],
            "to_node": curr["node_id"],
            "distance_km": dist_km,
            "elapsed_sec": round(dt_sec, 2),
            "implied_speed_kmh": speed_kmh,
            "speed_anomaly_flag": is_anomaly,
        }
        legs.append(leg)
        if is_anomaly:
            anomaly_flags.append(
                {
                    "leg": f"{prev['node_id']} -> {curr['node_id']}",
                    "implied_speed_kmh": speed_kmh,
                    "reason": "Impossible corridor speed or inverted chronology",
                }
            )

    total_span_sec = (
        round(nodes[-1]["_sort_epoch"] - nodes[0]["_sort_epoch"], 2)
        if len(nodes) >= 2
        else 0.0
    )
    total_dwell_sec = round(sum(float(n.get("dwell_sec", 0.0)) for n in nodes), 2)

    # Clean internal sort keys before returning
    clean_timeline = [
        {k: v for k, v in n.items() if not k.startswith("_")} for n in nodes
    ]

    features: list[dict[str, Any]] = []
    for order_idx, item in enumerate(clean_timeline, start=1):
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [item["longitude"], item["latitude"]],
                },
                "properties": {**item, "sequence_order": order_idx},
            }
        )

    if len(clean_timeline) >= 2:
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": [
                        [n["longitude"], n["latitude"]] for n in clean_timeline
                    ],
                },
                "properties": {
                    "feature_type": "ESCAPE_ROUTE_POLYLINE",
                    "total_distance_km": round(total_distance_km, 3),
                    "leg_count": len(legs),
                },
            }
        )

    return {
        "timeline_ist": clean_timeline,
        "legs": legs,
        "anomaly_flags": anomaly_flags,
        "summary": {
            "node_count": len(clean_timeline),
            "total_distance_km": round(total_distance_km, 3),
            "total_span_sec": total_span_sec,
            "total_dwell_sec": total_dwell_sec,
            "anomaly_count": len(anomaly_flags),
        },
        "geojson": {
            "type": "FeatureCollection",
            "features": features,
        },
    }

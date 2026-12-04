export type OfficerRole = "OFFICER" | "SUPERVISOR" | "AUDITOR";

export interface OfficerProfile {
  user_id: string;
  badge_id: string;
  full_name: string;
  role: OfficerRole;
  assigned_fir_numbers: string[];
}

export interface AuthSession {
  access_token: string;
  token_type: string;
  expires_in: number;
  officer: OfficerProfile;
}

export interface ForensicCase {
  case_id: string;
  fir_number: string;
  police_station: string;
  district: string;
  state: string;
  title: string;
  query_tamil: string;
  query_english: string;
  translated_query_en: string;
  suspect_photo_path: string;
  suspect_photo_sha256: string;
  is_synthetic_demo: number | boolean;
  status: string;
  created_by: string;
  created_at: string;
}

export interface PipelineStageState {
  stage_num: number;
  label: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
  elapsed_ms: number;
  detail: string;
}

export interface PipelineState {
  case_id: string;
  overall_status: string;
  error: string;
  stages: PipelineStageState[];
}

export interface HandoffLink {
  handoff_id: string;
  person_tracklet_id: string;
  vehicle_tracklet_id: string;
  proximity_px: number;
  dwell_to_departure_sec: number;
  plate_raw_ocr: string;
  plate_validated: string;
  ocr_engine: string;
  fastag_plaza_id: string;
  fastag_plaza_name: string;
  fastag_utc_ts: string;
  corridor_distance_km: number;
  implied_speed_kmh: number;
  speed_anomaly_flag: number | boolean;
  handoff_confidence: number;
}

export interface CandidateLead {
  lead_id: string;
  case_id: string;
  tracklet_id: string;
  clip_id: string;
  camera_id: string;
  camera_name: string;
  clip_sha256: string;
  face_score: number;
  body_score: number;
  text_score: number;
  handoff_score: number;
  fused_confidence: number;
  gate_status: "AUTO_HIGH" | "HOLD_MANUAL_REVIEW";
  officer_verdict: "PENDING" | "ACCEPTED" | "FLAGGED" | "REJECTED";
  raw_frame_path: string;
  annotated_frame_path: string;
  raw_frame_sha256: string;
  raw_osd_ts: string;
  calibrated_ist_ts: string;
  offset_applied_sec: number;
  adjudicated_by: string | null;
  adjudicated_at: string | null;
  reason_note: string;
  handoff?: HandoffLink | null;
}

export interface MatchedBackgroundVehicle {
  plate_number: string;
  camera_raw_osd_utc: string;
  anchor_utc: string;
  nominal_travel_sec: number;
  observed_offset_sec: number;
  is_inlier: boolean;
}

export interface ClockOffsetRecord {
  offset_id: string;
  camera_id: string;
  estimated_offset_sec: number;
  residual_mae_sec: number;
  solver_method: string;
  inlier_pair_count: number;
  sidecar_path: string;
  sidecar_sha256: string;
  matched_vehicles: MatchedBackgroundVehicle[];
}

export interface GisTimelineNode {
  node_id: string;
  node_type: "CCTV_CAMERA" | "FASTAG_TOLL_PLAZA";
  label: string;
  latitude: number;
  longitude: number;
  raw_osd_ts: string;
  calibrated_ist_ts: string;
  applied_offset_sec: number;
  dwell_sec: number;
  plate_validated?: string;
  implied_speed_kmh?: number;
  speed_anomaly_flag?: boolean;
}

export interface GisPayload {
  timeline_ist: GisTimelineNode[];
  legs: Array<{
    from_node: string;
    to_node: string;
    distance_km: number;
    elapsed_sec: number;
    implied_speed_kmh: number;
    speed_anomaly_flag: boolean;
  }>;
  anomaly_flags: Array<{ leg: string; implied_speed_kmh: number; reason: string }>;
  summary: {
    node_count: number;
    total_distance_km: number;
    total_span_sec: number;
    total_dwell_sec: number;
    anomaly_count: number;
  };
  geojson: {
    type: "FeatureCollection";
    features: Array<{
      type: "Feature";
      geometry: { type: string; coordinates: unknown };
      properties: Record<string, unknown>;
    }>;
  };
}

export interface AuditEvent {
  audit_id: number;
  case_id: string;
  fir_number: string;
  actor_badge_id: string;
  actor_role: OfficerRole;
  action_type: string;
  target_entity_type: string;
  target_entity_id: string;
  payload_json: string;
  prev_entry_hash: string;
  entry_hash: string;
  created_at: string;
}

export interface MediaClip {
  clip_id: string;
  camera_id: string;
  camera_name: string;
  file_name: string;
  file_size_bytes: number;
  sha256_hex: string;
  duration_sec: number;
  raw_osd_start_utc: string;
  calibrated_start_ist: string;
  applied_offset_sec: number;
}

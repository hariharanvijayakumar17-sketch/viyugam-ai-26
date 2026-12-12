import type {
  AuditEvent,
  AuthSession,
  CandidateLead,
  ClockOffsetRecord,
  ForensicCase,
  GisPayload,
  MediaClip,
  PipelineState,
} from "../types/forensic";

const API_BASE = "";

class OfflineForensicClient {
  private token: string | null = null;
  private unauthorizedHandler: (() => void) | null = null;

  setToken(token: string | null) {
    this.token = token;
  }

  /** Register a callback fired when the backend rejects our session (401). */
  onUnauthorized(handler: (() => void) | null) {
    this.unauthorizedHandler = handler;
  }

  /** Attach the session token under both the standard and fallback headers. */
  private authHeaders(): Record<string, string> {
    if (!this.token) return {};
    return {
      Authorization: `Bearer ${this.token}`,
      "X-Viyugam-Session": this.token,
    };
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...this.authHeaders(),
      ...(init.headers as Record<string, string>),
    };
    const resp = await fetch(`${API_BASE}${path}`, { ...init, headers });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({ detail: resp.statusText }));
      if (resp.status === 401 && path !== "/api/auth/login") {
        // Session missing/expired server-side: drop local state and bounce to sign-in.
        this.token = null;
        this.unauthorizedHandler?.();
        throw new Error("Session expired or rejected — please sign in again.");
      }
      throw new Error(errBody.detail || `Request failed (${resp.status})`);
    }
    return resp.json() as Promise<T>;
  }

  getHealth(): Promise<{
    status: string;
    product: string;
    air_gapped_mode: boolean;
    cloud_egress_blocked: boolean;
    human_gate_threshold: number;
    hardware_tier: string;
    keyframe_sample_fps: number;
  }> {
    return this.request("/api/health");
  }

  login(badge_id: string, password: string, fir_number?: string): Promise<AuthSession> {
    return this.request<AuthSession>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ badge_id, password, fir_number: fir_number || null }),
    });
  }

  listCases(): Promise<{ cases: ForensicCase[] }> {
    return this.request("/api/cases");
  }

  createCase(payload: {
    fir_number: string;
    police_station: string;
    district: string;
    title: string;
    query_tamil: string;
    query_english: string;
    suspect_photo_path: string;
    is_synthetic_demo: boolean;
  }): Promise<ForensicCase> {
    return this.request("/api/cases", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  loadSyntheticDemo(): Promise<{ case: ForensicCase; pipeline: PipelineState }> {
    return this.request("/api/cases/synthetic-demo", { method: "POST" });
  }

  getCaseDetail(caseId: string): Promise<{
    case: ForensicCase;
    merkle_batch: { merkle_root_hex: string; leaf_count: number } | null;
    media_clips: MediaClip[];
    pipeline: PipelineState;
    audit_chain_verification: { valid: boolean; checked_count: number; chain_head_hash?: string };
  }> {
    return this.request(`/api/cases/${caseId}`);
  }

  getLeads(caseId: string): Promise<{ leads: CandidateLead[] }> {
    return this.request(`/api/cases/${caseId}/leads`);
  }

  adjudicateLead(
    caseId: string,
    leadId: string,
    verdict: "ACCEPTED" | "FLAGGED" | "REJECTED",
    reason_note: string
  ): Promise<{ lead: CandidateLead; audit_entry: AuditEvent }> {
    return this.request(`/api/cases/${caseId}/leads/${leadId}/adjudicate`, {
      method: "POST",
      body: JSON.stringify({ verdict, reason_note }),
    });
  }

  getDrift(caseId: string): Promise<{ clock_offsets: ClockOffsetRecord[] }> {
    return this.request(`/api/cases/${caseId}/drift`);
  }

  getGis(caseId: string): Promise<GisPayload> {
    return this.request(`/api/cases/${caseId}/gis`);
  }

  getAudit(caseId: string): Promise<{
    verification: { valid: boolean; checked_count: number; chain_head_hash?: string };
    events: AuditEvent[];
  }> {
    return this.request(`/api/cases/${caseId}/audit`);
  }

  exportDossier(caseId: string): Promise<{ pdf_url: string; json_url: string }> {
    return this.request(`/api/cases/${caseId}/dossier/export`, { method: "POST" });
  }

  async downloadFile(url: string, filename: string): Promise<void> {
    const headers: Record<string, string> = {};
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    const resp = await fetch(`${API_BASE}${url}`, { headers });
    if (!resp.ok) throw new Error("Failed to download forensic dossier");
    const blob = await resp.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  }

  async fetchProtectedImageUrl(caseId: string, absolutePath: string): Promise<string> {
    if (!absolutePath) return "";
    const headers: Record<string, string> = this.authHeaders();
    const resp = await fetch(
      `${API_BASE}/api/cases/${caseId}/media/frame?path=${encodeURIComponent(absolutePath)}`,
      { headers }
    );
    if (!resp.ok) return "";
    const blob = await resp.blob();
    return URL.createObjectURL(blob);
  }
}

export const forensicApi = new OfflineForensicClient();

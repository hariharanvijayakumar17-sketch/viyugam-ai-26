# VIYUGAM AI — Security Policy

## Secret handling

- **No secrets in source control.** JWT signing keys, officer passphrases,
  private keys, and `.env` files must never be committed. Only `.env.example`
  (placeholders) is tracked.
- **JWT sessions** are signed with `VIYUGAM_JWT_SECRET` (HS256, 8-hour TTL).
  Generate per deployment:
  `python3 -c "import secrets; print(secrets.token_urlsafe(48))"`.
  When unset, the backend boots with an ephemeral process-local key and warns —
  sessions then invalidate on restart.
- **Demo officers** (`TN-IO-1042`, `TN-SP-0001`, `TN-AUD-009`) are seeded only
  on a brand-new database from `VIYUGAM_SEED_*_PASSWORD`, or with one-time
  random passphrases. Set `VIYUGAM_ENABLE_DEMO_SEED=0` in production.
- **Passwords** are stored as PBKDF2-HMAC-SHA256 (120,000 iterations) with a
  per-user salt; verification is constant-time.
- **Frontend** keeps the bearer token in memory only — never `localStorage`.
- **Evidence** stays read-only: raw DVR bytes are never modified; clock
  calibration lives in HMAC-signed JSON sidecars.

## Air-gap posture

- Inference worker runs with `network_mode: none`; backend/frontend share an
  `internal: true` bridge. No cloud egress by design.
- Nginx ships a strict Content-Security-Policy (`default-src 'self'`), and the
  UI bundles zero external fonts, CDNs, or tile endpoints.

## Reporting

Report suspected credential exposure or vulnerabilities to the workstation
administrator. Rotate `VIYUGAM_JWT_SECRET` immediately if a signing key is
believed to be compromised — rotation invalidates all active sessions.

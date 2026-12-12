"""
VIYUGAM AI — Offline FIR-Locked RBAC & HS256 JWT Authentication Service.

Pure-stdlib RFC 7519 HS256 JWT + PBKDF2-HMAC-SHA256 password hashing so
authentication runs 100% offline with zero external identity providers.
Enforces strict role permissions (OFFICER, SUPERVISOR, AUDITOR) and FIR-level
case isolation.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.config import ViyugamSettings, get_settings
from backend.db.repository import ForensicRepository

PBKDF2_ITERATIONS = 120_000

# Alternate session-token header. Some sandboxed preview / gateway proxies
# strip the standard `Authorization` header; the workstation accepts the same
# HS256 bearer token here as a fallback. Security-equivalent: same secret,
# same TTL, same verification — just a different header name.
SESSION_TOKEN_HEADER = "x-viyugam-session"

ROLE_PERMISSIONS: dict[str, frozenset[str]] = {
    "OFFICER": frozenset(
        {
            "case:read",
            "case:ingest",
            "pipeline:run",
            "lead:adjudicate",
            "dossier:export",
            "audit:read",
        }
    ),
    "SUPERVISOR": frozenset(
        {
            "case:create",
            "case:read",
            "case:ingest",
            "pipeline:run",
            "lead:adjudicate",
            "dossier:export",
            "audit:read",
            "user:manage",
        }
    ),
    "AUDITOR": frozenset(
        {
            "case:read",
            "audit:read",
            "dossier:read",
        }
    ),
}


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    """Derive a salted PBKDF2-HMAC-SHA256 password digest."""
    salt = salt_hex or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt),
        PBKDF2_ITERATIONS,
    )
    return dk.hex(), salt


def verify_password(password: str, stored_hash: str, salt_hex: str) -> bool:
    """Constant-time password verification."""
    candidate_hash, _ = hash_password(password, salt_hex=salt_hex)
    return hmac.compare_digest(candidate_hash, stored_hash)


def encode_hs256_jwt(payload: dict[str, Any], secret: str) -> str:
    """Issue a standard RFC 7519 HS256 JWT without external dependencies."""
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def decode_hs256_jwt(token: str, secret: str) -> dict[str, Any]:
    """Verify signature and expiration of an HS256 JWT."""
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Malformed JWT structure")
    header_b64, payload_b64, sig_b64 = parts
    header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
    if header.get("alg") != "HS256":
        raise ValueError("Unsupported JWT algorithm")
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(
        secret.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    actual_sig = _b64url_decode(sig_b64)
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise ValueError("Invalid JWT signature")
    payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    now = int(time.time())
    if "exp" in payload and now >= int(payload["exp"]):
        raise ValueError("Session token expired")
    return payload


@dataclass(frozen=True)
class AuthenticatedOfficer:
    """Verified officer identity extracted from an offline FIR-locked session token."""

    user_id: str
    badge_id: str
    full_name: str
    role: str
    assigned_fir_numbers: tuple[str, ...]

    def has_permission(self, permission: str) -> bool:
        return permission in ROLE_PERMISSIONS.get(self.role, frozenset())

    def can_access_fir(self, fir_number: str) -> bool:
        if self.role == "SUPERVISOR" and "*" in self.assigned_fir_numbers:
            return True
        return fir_number in self.assigned_fir_numbers


class AuthRBACService:
    """Offline authentication and FIR-locked authorization manager."""

    def __init__(
        self, repo: ForensicRepository, settings: ViyugamSettings | None = None
    ) -> None:
        self.repo = repo
        self.settings = settings or get_settings()

    def register_officer(
        self,
        *,
        badge_id: str,
        full_name: str,
        role: str,
        password: str,
        assigned_fir_numbers: list[str],
    ) -> dict[str, Any]:
        if role not in ROLE_PERMISSIONS:
            raise ValueError(f"Invalid role: {role}")
        pw_hash, pw_salt = hash_password(password)
        return self.repo.create_user(
            badge_id=badge_id,
            full_name=full_name,
            role=role,
            password_hash=pw_hash,
            password_salt=pw_salt,
            assigned_fir_numbers=assigned_fir_numbers,
        )

    def authenticate(
        self, badge_id: str, password: str, fir_number: str | None = None
    ) -> dict[str, Any]:
        """Verify officer credentials and optional FIR lock; issue offline JWT."""
        user = self.repo.get_user_by_badge(badge_id)
        if not user or not user["is_active"]:
            raise PermissionError("Invalid badge ID or inactive account")
        if not verify_password(password, user["password_hash"], user["password_salt"]):
            raise PermissionError("Invalid credentials")

        officer = AuthenticatedOfficer(
            user_id=user["user_id"],
            badge_id=user["badge_id"],
            full_name=user["full_name"],
            role=user["role"],
            assigned_fir_numbers=tuple(user["assigned_fir_numbers"]),
        )
        if fir_number and not officer.can_access_fir(fir_number):
            raise PermissionError(
                f"FIR access denied: badge {badge_id} is not authorized for {fir_number}"
            )

        now = int(time.time())
        claims = {
            "sub": officer.user_id,
            "badge_id": officer.badge_id,
            "full_name": officer.full_name,
            "role": officer.role,
            "assigned_firs": list(officer.assigned_fir_numbers),
            "locked_fir": fir_number,
            "iat": now,
            "exp": now + self.settings.jwt_ttl_seconds,
        }
        token = encode_hs256_jwt(claims, self.settings.jwt_secret_key)
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": self.settings.jwt_ttl_seconds,
            "officer": {
                "user_id": officer.user_id,
                "badge_id": officer.badge_id,
                "full_name": officer.full_name,
                "role": officer.role,
                "assigned_fir_numbers": list(officer.assigned_fir_numbers),
            },
        }

    def verify_token(self, token: str) -> AuthenticatedOfficer:
        claims = decode_hs256_jwt(token, self.settings.jwt_secret_key)
        return AuthenticatedOfficer(
            user_id=claims["sub"],
            badge_id=claims["badge_id"],
            full_name=claims["full_name"],
            role=claims["role"],
            assigned_fir_numbers=tuple(claims.get("assigned_firs", [])),
        )

    def assert_case_access(
        self, officer: AuthenticatedOfficer, fir_number: str, permission: str
    ) -> None:
        """Enforce both RBAC permission and FIR-level isolation."""
        if not officer.has_permission(permission):
            raise PermissionError(
                f"Role {officer.role} lacks required permission '{permission}'"
            )
        if not officer.can_access_fir(fir_number):
            raise PermissionError(
                f"FIR lock violation: badge {officer.badge_id} cannot access {fir_number}"
            )


# FastAPI Bearer Security Dependency
_bearer_scheme = HTTPBearer(auto_error=False)


def build_auth_dependency(auth_service: AuthRBACService):
    """Factory returning a FastAPI dependency that resolves AuthenticatedOfficer."""

    def _get_current_officer(
        request: Request,
        credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    ) -> AuthenticatedOfficer:
        token: str | None = credentials.credentials if credentials else None
        if not token:
            # Fallback for proxies/gateways that strip `Authorization`.
            fallback = (request.headers.get(SESSION_TOKEN_HEADER) or "").strip()
            if fallback.lower().startswith("bearer "):
                fallback = fallback[7:].strip()
            token = fallback or None
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=(
                    "Missing offline bearer session token "
                    "(Authorization header or x-viyugam-session)"
                ),
            )
        try:
            return auth_service.verify_token(token)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=str(exc),
            ) from exc

    return _get_current_officer

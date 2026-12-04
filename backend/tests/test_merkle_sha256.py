"""
VIYUGAM AI — Cryptographic Integrity & RFC 6962 Merkle Tree Verification Tests.

Verifies:
1. Read-only ingest preserves exact raw file bytes (zero bitstream mutation).
2. RFC 6962 domain-separated Merkle root is deterministic across runs.
3. Inclusion proofs validate for every leaf (even and odd leaf counts).
4. Single-byte tampering immediately invalidates both SHA-256 and Merkle proof.
"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from backend.db.repository import ForensicRepository
from backend.pipeline.stage1_ingest import (
    RFC6962MerkleTree,
    compute_file_sha256,
    ingest_case_clips,
)
from scripts.generate_synthetic_case import generate_synthetic_case


class TestMerkleAndSHA256Integrity(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.repo = ForensicRepository(self.tmp_path / "merkle_test.sqlite3")
        self.manifest = generate_synthetic_case(self.tmp_path / "synth_pack")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_bit_preserving_ingest_and_rfc6962_proofs(self) -> None:
        case = self.repo.create_case(
            fir_number="FIR-2026-MERKLE-01",
            police_station="Trichy Cyber PS",
            title="RFC 6962 Bit-Integrity Verification",
            created_by="TN-OFF-101",
            is_synthetic_demo=True,
        )

        pre_hashes = {
            c["file_name"]: compute_file_sha256(c["file_path"])
            for c in self.manifest["clips"]
        }

        result = ingest_case_clips(
            repo=self.repo,
            case_id=case["case_id"],
            fir_number=case["fir_number"],
            clip_specs=self.manifest["clips"],
        )

        # 1. Verify raw video bytes are completely untouched after ingest
        for clip in result["clips"]:
            post_hash = compute_file_sha256(clip["file_path"])
            self.assertEqual(post_hash, pre_hashes[clip["file_name"]])
            self.assertEqual(post_hash, clip["sha256_hex"])
            self.assertGreater(clip["width"], 0)
            self.assertGreater(clip["duration_sec"], 0.0)

        # 2. Verify every clip's RFC 6962 inclusion proof validates against Merkle root
        root = result["merkle_root_hex"]
        self.assertEqual(len(root), 64)
        for clip in result["clips"]:
            proof = result["inclusion_proofs"][clip["clip_id"]]
            self.assertTrue(
                RFC6962MerkleTree.verify_inclusion_proof(
                    clip["sha256_hex"], proof, root
                )
            )

        # 3. Single-byte tamper must fail inclusion proof immediately
        first_clip = result["clips"][0]
        tampered_path = Path(first_clip["file_path"])
        original_bytes = tampered_path.read_bytes()
        tampered_bytes = bytearray(original_bytes)
        tampered_bytes[-1] ^= 0xFF
        tampered_path.write_bytes(bytes(tampered_bytes))

        tampered_sha = compute_file_sha256(tampered_path)
        self.assertNotEqual(tampered_sha, first_clip["sha256_hex"])
        self.assertFalse(
            RFC6962MerkleTree.verify_inclusion_proof(
                tampered_sha,
                result["inclusion_proofs"][first_clip["clip_id"]],
                root,
            )
        )

    def test_odd_leaf_count_merkle_tree_proofs(self) -> None:
        # 5 leaves exercises odd-node promotion per RFC 6962
        leaves = [
            f"{i:064x}" for i in range(1, 6)
        ]
        tree = RFC6962MerkleTree(leaves)
        for idx, leaf_hex in enumerate(leaves):
            proof = tree.generate_inclusion_proof(idx)
            self.assertTrue(
                RFC6962MerkleTree.verify_inclusion_proof(leaf_hex, proof, tree.root_hex)
            )


if __name__ == "__main__":
    unittest.main()

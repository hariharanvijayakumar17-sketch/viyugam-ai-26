"""
VIYUGAM AI — Offline Tamil <-> English Query Translation Service.

Wraps `argostranslate` (CPU CTranslate2 offline `.argosmodel` package) with a
clean plugin adapter slot for `IndicTrans2` when GPU/checkpoint assets are
installed, plus a deterministic offline forensic Tamil lexicon fallback so
air-gapped deployments and tests work with zero internet access.
"""

from __future__ import annotations

import re
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class TranslationResult:
    source_text: str
    translated_text: str
    source_lang: str
    target_lang: str
    engine: str
    is_fallback: bool = False


class TranslatorAdapter(ABC):
    """Abstract offline translator interface."""

    engine_name: str = "abstract"

    @abstractmethod
    def translate(self, text: str, source_lang: str = "ta", target_lang: str = "en") -> str:
        """Translate text offline without any network requests."""


class ArgosTranslateAdapter(TranslatorAdapter):
    """CPU-first offline translator backed by local `.argosmodel` CTranslate2 files."""

    engine_name = "argostranslate_ctranslate2_offline"

    def __init__(self, model_path: Path | str | None = None) -> None:
        import argostranslate.package  # type: ignore
        import argostranslate.translate  # type: ignore

        if model_path and Path(model_path).is_file():
            argostranslate.package.install_from_path(str(model_path))
        self._translate = argostranslate.translate

    def translate(self, text: str, source_lang: str = "ta", target_lang: str = "en") -> str:
        return str(self._translate.translate(text, source_lang, target_lang))


class IndicTrans2Adapter(TranslatorAdapter):
    """
    Plugin adapter slot for local IndicTrans2 weights (AI4Bharat) when GPU
    or quantized CTranslate2 checkpoints are mounted under models/indictrans2/.
    """

    engine_name = "indictrans2_local_checkpoint"

    def __init__(self, checkpoint_dir: Path | str) -> None:
        self.checkpoint_dir = Path(checkpoint_dir)
        if not self.checkpoint_dir.is_dir():
            raise FileNotFoundError(
                f"IndicTrans2 local checkpoint directory not found: {self.checkpoint_dir}"
            )
        # Lazy load transformers strictly in offline mode
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer  # type: ignore

        self._tokenizer = AutoTokenizer.from_pretrained(
            str(self.checkpoint_dir), local_files_only=True, trust_remote_code=True
        )
        self._model = AutoModelForSeq2SeqLM.from_pretrained(
            str(self.checkpoint_dir), local_files_only=True, trust_remote_code=True
        )

    def translate(self, text: str, source_lang: str = "ta", target_lang: str = "en") -> str:
        inputs = self._tokenizer(text, return_tensors="pt", padding=True)
        outputs = self._model.generate(**inputs, max_new_tokens=128)
        return str(self._tokenizer.decode(outputs[0], skip_special_tokens=True))


class ForensicTamilLexiconFallback(TranslatorAdapter):
    """
    Deterministic zero-dependency Tamil -> English forensic attribute translator.
    Covers common Indian law-enforcement appearance, clothing, color, and vehicle
    descriptions when `.argosmodel` or IndicTrans2 weights are not mounted.
    """

    engine_name = "offline_forensic_tamil_lexicon_fallback"

    PHRASE_MAP: tuple[tuple[str, str], ...] = (
        ("நீல நிற சட்டை", "blue jacket"),
        ("நீல சட்டை", "blue shirt"),
        ("மஞ்சள் சால்வை", "ochre yellow scarf"),
        ("சிவப்பு சட்டை", "red shirt"),
        ("கருப்பு சட்டை", "black shirt"),
        ("வெள்ளை சட்டை", "white shirt"),
        ("வெள்ளை காரில்", "white hatchback car"),
        ("வெள்ளை கார்", "white car"),
        ("கருப்பு கார்", "black car"),
        ("இருசக்கர வாகனம்", "two-wheeler motorcycle"),
        ("மோட்டார் சைக்கிள்", "motorcycle"),
        ("ஆட்டோ", "auto rickshaw"),
        ("அணிந்த நபர்", "person wearing"),
        ("நபர்", "person"),
        ("சிறுவன்", "boy"),
        ("சிறுமி", "girl"),
        ("குழந்தை", "child"),
        ("பெண்", "woman"),
        ("ஆண்", "man"),
        ("மற்றும்", "and"),
        ("ஏறிச் சென்றார்", "boarding and departing in"),
        ("நடந்து சென்றார்", "walking"),
        ("ஓடினார்", "running"),
        ("தப்பிச் சென்றார்", "fleeing"),
        ("பை", "bag"),
        ("தொப்பி", "cap"),
        ("கண்ணாடி", "glasses"),
    )

    def translate(self, text: str, source_lang: str = "ta", target_lang: str = "en") -> str:
        if source_lang == target_lang or not self._contains_tamil(text):
            return text.strip()
        working = text.strip()
        matched_tokens: list[str] = []
        for ta_phrase, en_phrase in self.PHRASE_MAP:
            if ta_phrase in working:
                matched_tokens.append(en_phrase)
                working = working.replace(ta_phrase, " ")
        if matched_tokens:
            return " ".join(matched_tokens)
        return f"Investigative query (Tamil untranslated): {text.strip()}"

    @staticmethod
    def _contains_tamil(text: str) -> bool:
        return bool(re.search(r"[\u0B80-\u0BFF]", text))


class OfflineQueryTranslator:
    """Orchestrates offline Tamil -> English translation with deterministic fallback."""

    def __init__(
        self,
        *,
        models_dir: Path | str | None = None,
        prefer_indictrans2: bool = False,
    ) -> None:
        self.models_dir = Path(models_dir) if models_dir else None
        self._adapter = self._resolve_adapter(prefer_indictrans2=prefer_indictrans2)

    def _resolve_adapter(self, prefer_indictrans2: bool) -> TranslatorAdapter:
        if prefer_indictrans2 and self.models_dir:
            it2_dir = self.models_dir / "indictrans2"
            if it2_dir.is_dir():
                try:
                    return IndicTrans2Adapter(it2_dir)
                except Exception:
                    pass

        try:
            argos_pkg = (
                self.models_dir / "translate-ta_en.argosmodel"
                if self.models_dir
                else None
            )
            return ArgosTranslateAdapter(model_path=argos_pkg)
        except Exception:
            return ForensicTamilLexiconFallback()

    def translate_to_english(
        self, query_tamil: str = "", query_english: str = ""
    ) -> TranslationResult:
        """Translate Tamil query offline and fuse with any supplied English query."""
        ta = (query_tamil or "").strip()
        en = (query_english or "").strip()

        if not ta and en:
            return TranslationResult(
                source_text=en,
                translated_text=en,
                source_lang="en",
                target_lang="en",
                engine="passthrough_english",
                is_fallback=False,
            )

        translated = self._adapter.translate(ta, source_lang="ta", target_lang="en")
        combined = translated if not en else f"{en}; {translated}"
        return TranslationResult(
            source_text=ta,
            translated_text=combined,
            source_lang="ta",
            target_lang="en",
            engine=self._adapter.engine_name,
            is_fallback=isinstance(self._adapter, ForensicTamilLexiconFallback),
        )

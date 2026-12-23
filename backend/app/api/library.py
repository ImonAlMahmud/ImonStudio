"""Sound library API: browse / preview SFX and BGM presets, generate BGM on demand."""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.core.config import ASSETS_DIR, BGM_CACHE_DIR
from app.services.audio_synth import bgm as bgm_synth

router = APIRouter(prefix="/api/library", tags=["library"])

SFX_DIR = ASSETS_DIR / "sfx"
BGM_DIR = ASSETS_DIR / "bgm"


def _safe(base: Path, rel: str) -> Path:
    p = (base / rel).resolve()
    if base.resolve() not in p.parents or p.suffix.lower() != ".wav" or not p.is_file():
        raise HTTPException(404, "File not found")
    return p


def _sfx_manifest() -> dict:
    mf = SFX_DIR / "manifest.json"
    if not mf.is_file():
        # Library missing: build it once (takes ~10 s).
        from app.services.audio_synth.sfx import build_library
        return build_library(SFX_DIR)
    return json.loads(mf.read_text(encoding="utf-8"))


@router.get("/sfx")
def list_sfx(look: str | None = None, category: str | None = None, q: str | None = None):
    m = _sfx_manifest()
    items = m["sounds"]
    if look:
        items = [s for s in items if s["look"] == look]
    if category:
        items = [s for s in items if s["category"] == category]
    if q:
        ql = q.lower()
        items = [s for s in items if ql in s["sfx"].lower() or any(ql in t for t in s["tags"])]
    cats = sorted({s["category"] for s in m["sounds"]})
    return {"total": len(m["sounds"]), "categories": cats, "license": m.get("license", ""), "items": items}


@router.get("/sfx/file")
def sfx_file(path: str = Query(...)):
    return FileResponse(_safe(SFX_DIR, path), media_type="audio/wav")


@router.get("/bgm")
def list_bgm():
    presets = []
    for pid, p in bgm_synth.PRESETS.items():
        sample = BGM_DIR / f"{pid}.wav"
        presets.append({
            "id": pid, "label": p.label, "bpm": p.bpm, "look": p.look, "tags": p.tags,
            "mode": "minor" if p.scale == bgm_synth.MINOR else "major",
            "sample": f"{pid}.wav" if sample.is_file() else None,
        })
    return {"presets": presets}


@router.get("/bgm/file")
def bgm_file(name: str = Query(...), generated: bool = False):
    return FileResponse(_safe(BGM_CACHE_DIR if generated else BGM_DIR, name), media_type="audio/wav")


class BgmRequest(BaseModel):
    preset: str = "airy_corporate"
    duration: float = Field(30.0, ge=8, le=300)
    bpm: int | None = Field(None, ge=50, le=170)
    seed: int = 1


@router.post("/bgm/generate")
def generate_bgm(req: BgmRequest):
    if req.preset not in bgm_synth.PRESETS:
        raise HTTPException(400, "Unknown preset")
    name = re.sub(r"[^a-z0-9_]", "", f"{req.preset}_{int(req.duration)}s_{req.bpm or 0}bpm_s{req.seed}") + ".wav"
    out = BGM_CACHE_DIR / name
    t0 = time.time()
    if not out.is_file():
        BGM_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        audio = bgm_synth.generate_bgm(req.preset, req.duration, req.seed, req.bpm)
        bgm_synth.write_wav(out, audio)
    return {"name": name, "generated": True, "seconds": round(time.time() - t0, 1), "duration": req.duration}

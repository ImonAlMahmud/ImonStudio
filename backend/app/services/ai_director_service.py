import json
import re
from typing import Any
import httpx
from app.services.secrets_service import get_ai_api_key

PROVIDERS = [
    {
        "id": "gemini",
        "name": "Google Gemini API",
        "default_model": "gemini-2.0-flash",
        "models": ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"],
    },
    {
        "id": "groq",
        "name": "Groq API",
        "default_model": "llama-3.3-70b-versatile",
        "models": ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768"],
    },
    {
        "id": "cloudflare",
        "name": "Cloudflare Workers AI",
        "default_model": "@cf/meta/llama-3.1-8b-instruct",
        "models": ["@cf/meta/llama-3.1-8b-instruct", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/qwen/qwen2.5-7b-instruct-awq"],
    },
    {
        "id": "opencode",
        "name": "OpenCode / OpenAI-Compatible API",
        "default_model": "gpt-4o-mini",
        "models": ["gpt-4o-mini", "gpt-4o", "claude-3-5-sonnet"],
    },
]

SYSTEM_PROMPT = """You are a senior video director for Product Video Studio.
Convert the user's structured Markdown script & video direction into a STRICT JSON object for a video project.
Return ONLY valid JSON with no markdown commentary outside the JSON block.

Canvas coordinate system:
- For 16:9: center is x=960, y=540 (width=1920, height=1080)
- For 9:16: center is x=540, y=960 (width=1080, height=1920)
- For 1:1: center is x=540, y=540 (width=1080, height=1080)

Required JSON schema:
{
  "name": "Project Title",
  "product_name": "Product Name",
  "category": "saas | wordpress_plugin | web_app | mobile_app | digital_product | education | other",
  "description": "Short description",
  "language": "en | bn",
  "aspect_ratio": "16:9 | 9:16 | 1:1 | 4:5",
  "resolution": "1080p",
  "fps": 30,
  "scenes": [
    {
      "name": "Scene Title",
      "scene_type": "hook | intro | feature | demo | comparison | security | pricing | outro | custom",
      "duration_seconds": 5.0,
      "transition": "fade | crossfade | slide | wipe | zoom | blur | push | dipToBlack | none",
      "narration": "Voiceover script for this scene",
      "on_screen_text": "Main headline text",
      "notes": "Direction notes",
      "background": {"type": "gradient", "color1": "#0f172a", "color2": "#1e293b", "angle": 135},
      "layers": [
        {
          "name": "Layer Name",
          "layer_type": "text | rectangle | circle | line | arrow | highlight_box",
          "content": "Text if text layer, else empty string",
          "x": 960,
          "y": 540,
          "width": 1200,
          "height": 180,
          "start_time": 0.0,
          "end_time": 5.0,
          "z_index": 2,
          "style": {"fontSize": 76, "fontWeight": 800, "color": "#ffffff", "textAlign": "center"},
          "animation": {"entrance": {"preset": "slideUp", "duration": 0.6}}
        }
      ]
    }
  ],
  "subtitles": [
    {"text": "Subtitle line", "start_time": 0.0, "end_time": 3.0}
  ]
}
Keep layers clean, readable, well-spaced on the canvas, and use appropriate animations (fadeIn, slideUp, slideDown, slideLeft, slideRight, zoomIn, popIn, bounceIn, drawOn, typewriter)."""


def _extract_json(raw: str) -> dict[str, Any]:
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    data = json.loads(text)
    if not isinstance(data, dict) or "scenes" not in data:
        raise ValueError("AI response JSON did not contain a valid 'scenes' array.")
    return data


async def _call_provider(
    provider: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    api_key: str,
    cloudflare_account_id: str = "",
    opencode_base_url: str = "",
) -> str:
    p = provider.lower().strip()
    async with httpx.AsyncClient(timeout=90.0) as client:
        if p == "gemini":
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
            r = await client.post(
                url,
                params={"key": api_key},
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"},
                },
            )
            if r.status_code != 200:
                raise RuntimeError(f"Gemini API error ({r.status_code}): {r.text[:300]}")
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]

        if p == "groq":
            r = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "temperature": 0.3,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if r.status_code != 200:
                raise RuntimeError(f"Groq API error ({r.status_code}): {r.text[:300]}")
            return r.json()["choices"][0]["message"]["content"]

        if p == "cloudflare":
            if not cloudflare_account_id.strip():
                raise ValueError("Cloudflare Account ID is required for Cloudflare Workers AI.")
            url = f"https://api.cloudflare.com/client/v4/accounts/{cloudflare_account_id.strip()}/ai/run/{model}"
            r = await client.post(
                url,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ]
                },
            )
            if r.status_code != 200:
                raise RuntimeError(f"Cloudflare Workers AI error ({r.status_code}): {r.text[:300]}")
            result = r.json().get("result", {})
            return result.get("response") or result.get("choices", [{}])[0].get("message", {}).get("content", "")

        if p == "opencode":
            base = (opencode_base_url or "https://api.openai.com/v1").rstrip("/")
            url = f"{base}/chat/completions"
            r = await client.post(
                url,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "temperature": 0.3,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            if r.status_code != 200:
                raise RuntimeError(f"OpenCode API error ({r.status_code}): {r.text[:300]}")
            return r.json()["choices"][0]["message"]["content"]

    raise ValueError(f"Unsupported AI provider: {provider}")


async def test_ai_connection(
    provider: str,
    model: str,
    cloudflare_account_id: str = "",
    opencode_base_url: str = "",
) -> dict[str, Any]:
    api_key = get_ai_api_key(provider)
    if not api_key:
        return {"connected": False, "error": f"No API key configured for '{provider}'."}
    try:
        reply = await _call_provider(
            provider=provider,
            model=model,
            system_prompt="Reply strictly with the word OK.",
            user_prompt="Ping",
            api_key=api_key,
            cloudflare_account_id=cloudflare_account_id,
            opencode_base_url=opencode_base_url,
        )
        return {"connected": True, "reply": reply.strip()[:80]}
    except Exception as e:
        return {"connected": False, "error": str(e)}


async def generate_blueprint_from_md(
    md_content: str,
    provider: str,
    model: str,
    cloudflare_account_id: str = "",
    opencode_base_url: str = "",
) -> dict[str, Any]:
    api_key = get_ai_api_key(provider)
    if not api_key:
        raise ValueError(f"No API key configured for '{provider}'. Add it in Settings → AI Director API.")
    raw = await _call_provider(
        provider=provider,
        model=model,
        system_prompt=SYSTEM_PROMPT,
        user_prompt=f"Convert this video script & direction markdown into a project JSON:\n\n{md_content}",
        api_key=api_key,
        cloudflare_account_id=cloudflare_account_id,
        opencode_base_url=opencode_base_url,
    )
    return _extract_json(raw)


REFINE_SYSTEM_PROMPT = """You are a senior motion graphics director for Product Video Studio.
The user wants to improve or update an existing video scene's visual style, colors, typography, layout, or animations based on their prompt.
You will receive the current scene JSON (with its background, transition, narration, and layers).
Return ONLY valid JSON with the updated scene fields and updated layers. Keep existing layer IDs unchanged! Do not delete asset-backed layers (image/video).
NEVER put HTML tags (like <span>, <b>, or style="...") inside layer "content"; use plain text only and put styling in the "style" object.

Supported background modes:
- Animated Mesh (RECOMMENDED for premium look): {"type": "mesh", "look": "light" | "dark", "accent": "indigo" | "sky" | "pink" | "teal" | "orange"}
  - For "light" (Aurora Light): use dark text "#0b1020" / "#475069", white cards "#ffffff", soft indigo shadow.
  - For "dark" (Cinematic Dark): use white text "#f8fafc" / "#a5b4fc", deep navy cards "#101a3a", glow shadow.
- Gradient: {"type": "gradient", "color1": "#...", "color2": "#...", "angle": 135}
- Solid: {"type": "solid", "color1": "#..."}

Required JSON schema:
{
  "transition": "fade | crossfade | slide | wipe | zoom | blur | push | dipToBlack | none",
  "background": {"type": "mesh", "look": "light | dark", "accent": "indigo | sky | pink | teal | orange"},
  "narration": "Optional updated narration",
  "notes": "Short 1-sentence summary of visual improvements made",
  "layers": [
    {
      "id": "KEEP_EXISTING_ID",
      "content": "Updated text if text layer",
      "x": 960, "y": 540, "width": 800, "height": 160,
      "style": {"fontSize": 72, "fontWeight": 800, "letterSpacing": -2, "color": "#ffffff", "backgroundColor": "", "borderRadius": 24, "textAlign": "center"},
      "animation": {"entrance": {"preset": "slideUp", "duration": 0.6}, "emphasis": {"preset": "none", "intensity": 0.5}}
    }
  ]
}"""


_ACCENT_HEX = {
    "indigo": ("#4f46e5", "#6366f1", "#818cf8"),
    "sky": ("#0284c7", "#0ea5e9", "#38bdf8"),
    "pink": ("#db2777", "#ec4899", "#f472b6"),
    "teal": ("#0d9488", "#14b8a6", "#2dd4bf"),
    "orange": ("#ea580c", "#f97316", "#fb923c"),
}


def _apply_look_palette(scene_snapshot: dict[str, Any], look: str, accent: str) -> dict[str, Any]:
    dark = look == "dark"
    chip_bg, accent_main, accent_soft = _ACCENT_HEX.get(accent, _ACCENT_HEX["indigo"])
    txt = "#f8fafc" if dark else "#0b1020"
    soft = "#cbd5e1" if dark else "#475069"
    card_bg = "#101a3a" if dark else "#ffffff"
    card_border = "rgba(148,163,255,0.25)" if dark else "rgba(255,255,255,0.95)"
    shadow = (
        "0 24px 60px rgba(0,0,0,0.55), 0 0 70px rgba(79,70,229,0.25)"
        if dark
        else "0 2px 4px rgba(15,23,42,0.05), 0 18px 40px rgba(79,70,229,0.14), 0 50px 90px rgba(79,70,229,0.10)"
    )

    out_layers = []
    for lyr in scene_snapshot.get("layers", []):
        st = dict(lyr.get("style") or {})
        lt = lyr.get("layer_type", "text")
        name_l = (lyr.get("name") or "").lower()
        if lt in ("text", "subtitle"):
            has_pill = bool(st.get("backgroundColor"))
            if has_pill or "cta" in name_l or "button" in name_l or "chip" in name_l or "badge" in name_l:
                if has_pill:
                    st["backgroundColor"] = chip_bg
                    st["color"] = "#ffffff"
                else:
                    st["color"] = accent_soft if dark else accent_main
            elif "stat" in name_l or "label" in name_l or (st.get("fontSize", 40) <= 26 and st.get("letterSpacing", 0) >= 2):
                st["color"] = accent_soft if dark else accent_main
            elif st.get("fontSize", 56) >= 48:
                st["color"] = txt
            else:
                st["color"] = soft
        elif lt in ("rectangle", "card"):
            st["fill"] = card_bg
            st["borderColor"] = card_border
            st["borderWidth"] = 1
            st["borderRadius"] = max(20, int(st.get("borderRadius") or 24))
            st["shadow"] = shadow
            st["color"] = txt
        elif lt == "highlight_box":
            st["borderColor"] = accent_soft if dark else accent_main
            st["fill"] = accent_main
        elif lt in ("line", "arrow"):
            st["strokeColor"] = accent_soft if dark else accent_main
            st["fill"] = accent_soft if dark else accent_main

        out_layers.append({
            "id": lyr["id"],
            "style": st,
            "animation": lyr.get("animation") or {},
        })

    return {
        "background": {"type": "mesh", "look": look, "accent": accent},
        "subtitle_style": {"highlightColor": chip_bg},
        "notes": f"Applied {'Cinematic Dark' if dark else 'Aurora Light'} ({accent} accent)",
        "layers": out_layers,
    }


def local_visual_refine(
    scene_snapshot: dict[str, Any],
    prompt: str = "",
    preset: str | None = None,
) -> dict[str, Any]:
    """Deterministic local visual enhancer for instant presets and offline prompt styling."""
    p = (prompt or "").lower()
    cur_bg = scene_snapshot.get("background") or {}
    cur_look = cur_bg.get("look") or ("light" if str(cur_bg.get("color1", "")).lower().startswith("#e") or str(cur_bg.get("color1", "")).lower().startswith("#f") else "dark")
    cur_accent = cur_bg.get("accent") or "indigo"
    # Infer accent from custom gradient hex if user already painted a custom gradient
    c2 = str(cur_bg.get("color2") or "").lower()
    if cur_bg.get("type") == "gradient" and c2.startswith("#") and len(c2) == 7:
        try:
            r, g, b = int(c2[1:3], 16), int(c2[3:5], 16), int(c2[5:7], 16)
            if r > 180 and g < 110 and b < 130:
                cur_accent = "pink"
            elif b > 170 and r < 100:
                cur_accent = "sky"
            elif g > 150 and r < 90:
                cur_accent = "teal"
            elif r > 200 and g > 100 and b < 80:
                cur_accent = "orange"
        except Exception:
            pass

    preset_map = {
        "aurora_light": ("light", cur_accent),
        "cinematic_dark": ("dark", cur_accent),
        "teal_glow": (cur_look, "teal"),
        "pink_pop": (cur_look, "pink"),
        "sky_fresh": (cur_look, "sky"),
        "orange_warm": (cur_look, "orange"),
        "indigo_pro": (cur_look, "indigo"),
    }

    if preset in preset_map:
        look, accent = preset_map[preset]
        return _apply_look_palette(scene_snapshot, look, accent)

    if preset == "kinetic_bold":
        out_layers = []
        for idx, lyr in enumerate(scene_snapshot.get("layers", [])):
            st = dict(lyr.get("style") or {})
            anim = dict(lyr.get("animation") or {})
            if lyr.get("layer_type") in ("text", "subtitle"):
                fs = int(st.get("fontSize") or 56)
                if fs >= 48:
                    st["fontWeight"] = 800
                    st["letterSpacing"] = -2.5
                    st["lineHeight"] = 1.08
                anim["entrance"] = {"preset": "slideUp", "duration": 0.65, "delay": round(idx * 0.12, 2)}
            out_layers.append({"id": lyr["id"], "style": st, "animation": anim})
        return {"notes": "Upgraded to bold kinetic typography", "layers": out_layers}

    if preset == "clean_cards":
        dark = cur_look == "dark"
        shadow = (
            "0 24px 60px rgba(0,0,0,0.55), 0 0 70px rgba(79,70,229,0.22)"
            if dark
            else "0 2px 4px rgba(15,23,42,0.05), 0 18px 40px rgba(79,70,229,0.14)"
        )
        out_layers = []
        for lyr in scene_snapshot.get("layers", []):
            st = dict(lyr.get("style") or {})
            if lyr.get("layer_type") in ("rectangle", "image", "video", "screen_recording"):
                st["borderRadius"] = 24
                st["shadow"] = shadow
                st["borderWidth"] = 1
                st["borderColor"] = "rgba(148,163,255,0.25)" if dark else "rgba(255,255,255,0.95)"
            out_layers.append({"id": lyr["id"], "style": st, "animation": lyr.get("animation") or {}})
        return {"notes": "Polished cards & frames with soft elevation", "layers": out_layers}

    if preset == "dynamic_motion":
        out_layers = []
        for idx, lyr in enumerate(scene_snapshot.get("layers", [])):
            anim = dict(lyr.get("animation") or {})
            ent = "popIn" if lyr.get("layer_type") in ("rectangle", "highlight_box") else "slideUp"
            anim["entrance"] = {"preset": ent, "duration": 0.65, "delay": round(idx * 0.15, 2)}
            out_layers.append({"id": lyr["id"], "style": lyr.get("style") or {}, "animation": anim})
        return {"transition": "zoom", "notes": "Added zoom transition & staggered motion", "layers": out_layers}

    # Custom hex color support (e.g. from Quick Color Theme picker: "custom_hex:#bb1e35")
    hex_match = re.search(r"#([0-9a-fA-F]{6})\b", prompt or "")
    if hex_match and ("custom_hex" in p or "color" in p or "theme" in p or "pill" in p or "subtitle" in p):
        custom_hex = f"#{hex_match.group(1).lower()}"
        res = _apply_look_palette(scene_snapshot, cur_look, cur_accent)
        for lyr in res["layers"]:
            orig = next((x for x in scene_snapshot.get("layers", []) if x["id"] == lyr["id"]), {})
            st = lyr["style"]
            name_l = (orig.get("name") or "").lower()
            if orig.get("layer_type") in ("text", "subtitle") and (st.get("backgroundColor") or "pill" in name_l or "badge" in name_l or "cta" in name_l or "button" in name_l):
                st["backgroundColor"] = custom_hex
                st["color"] = "#ffffff"
            elif orig.get("layer_type") == "highlight_box":
                st["borderColor"] = custom_hex
                st["fill"] = custom_hex
            elif orig.get("layer_type") in ("line", "arrow"):
                st["strokeColor"] = custom_hex
                st["fill"] = custom_hex
        res["background"] = {"type": "gradient", "look": cur_look, "accent": cur_accent, "color1": "#eef2ff" if cur_look == "light" else "#090d16", "color2": custom_hex}
        res["subtitle_style"] = {"highlightColor": custom_hex}
        res["notes"] = f"Applied custom color theme ({custom_hex})"
        return res

    # Natural-language keyword interpretation
    target_look = cur_look
    if any(w in p for w in ("light", "aurora", "bright", "white", "clean", "apple")):
        target_look = "light"
    elif any(w in p for w in ("dark", "cinematic", "navy", "night", "black")):
        target_look = "dark"

    target_accent = cur_accent
    for acc_name, kws in (
        ("teal", ("teal", "green", "emerald", "mint")),
        ("pink", ("pink", "rose", "magenta", "crimson", "red")),
        ("sky", ("sky", "blue", "cyan", "ocean")),
        ("orange", ("orange", "amber", "gold", "warm", "yellow")),
        ("indigo", ("indigo", "purple", "violet")),
    ):
        if any(k in p for k in kws):
            target_accent = acc_name
            break

    res = _apply_look_palette(scene_snapshot, target_look, target_accent)
    # If user specifically asked to style pill/eyebrow/subtitle without asking to change background, keep custom gradient if present
    wants_pill_or_sub = any(w in p for w in ("eyebrow", "pill", "badge", "subtitle", "highlight", "highlighter", "button"))
    wants_bg_change = any(w in p for w in ("background", "bg", "aurora", "dark", "light", "mesh", "theme", "sky", "pink", "teal", "orange", "indigo"))
    if wants_pill_or_sub and not wants_bg_change and cur_bg.get("type") == "gradient":
        res["background"] = cur_bg
    if any(w in p for w in ("zoom", "slide", "wipe", "fade", "blur", "push")):
        for tr in ("zoom", "slide", "wipe", "fade", "blur", "push"):
            if tr in p:
                res["transition"] = tr
                break
    if any(w in p for w in ("bold", "bigger", "kinetic", "pop", "modern", "tight")):
        for idx, lyr in enumerate(res["layers"]):
            orig = next((x for x in scene_snapshot.get("layers", []) if x["id"] == lyr["id"]), {})
            if orig.get("layer_type") in ("text", "subtitle") and int(lyr["style"].get("fontSize") or 40) >= 48:
                lyr["style"]["fontWeight"] = 800
                lyr["style"]["letterSpacing"] = -2.5
                lyr["animation"]["entrance"] = {"preset": "slideUp", "duration": 0.65, "delay": round(idx * 0.12, 2)}
    res["notes"] = f"Styled via Local Smart Engine ({target_look} · {target_accent})"
    return res


async def improve_scene_visuals(
    scene_snapshot: dict[str, Any],
    prompt: str,
    provider: str,
    model: str,
    preset: str | None = None,
    cloudflare_account_id: str = "",
    opencode_base_url: str = "",
) -> tuple[dict[str, Any], bool]:
    """Use configured LLM for custom prompts when available; otherwise use local_visual_refine."""
    if preset:
        return local_visual_refine(scene_snapshot, prompt, preset), False
    if "custom_hex:" in (prompt or "").lower():
        return local_visual_refine(scene_snapshot, prompt, None), False
    api_key = get_ai_api_key(provider)
    if not api_key:
        return local_visual_refine(scene_snapshot, prompt, None), False
    try:
        data = await refine_scene_with_ai(
            scene_snapshot=scene_snapshot,
            prompt=prompt,
            provider=provider,
            model=model,
            cloudflare_account_id=cloudflare_account_id,
            opencode_base_url=opencode_base_url,
        )
        return data, True
    except Exception:
        fallback = local_visual_refine(scene_snapshot, prompt, None)
        fallback["notes"] = f"{fallback.get('notes', 'Styled locally')} (AI busy — local engine used)"
        return fallback, False


async def refine_scene_with_ai(
    scene_snapshot: dict[str, Any],
    prompt: str,
    provider: str,
    model: str,
    cloudflare_account_id: str = "",
    opencode_base_url: str = "",
) -> dict[str, Any]:
    api_key = get_ai_api_key(provider)
    if not api_key:
        raise ValueError(f"No API key configured for '{provider}'. Add it in Settings → AI Director API.")
    user_prompt = f"User Improvement Prompt:\n{prompt}\n\nCurrent Scene JSON:\n{json.dumps(scene_snapshot, ensure_ascii=False)}"
    raw = await _call_provider(
        provider=provider,
        model=model,
        system_prompt=REFINE_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        api_key=api_key,
        cloudflare_account_id=cloudflare_account_id,
        opencode_base_url=opencode_base_url,
    )
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    else:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            text = text[start : end + 1]
    data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("AI response did not return a valid JSON object.")
    return data

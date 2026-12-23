import re


def _parse_timestamp(ts: str) -> float:
    ts = ts.strip().replace(",", ".")
    parts = ts.split(":")
    if len(parts) == 3:
        h, m, s = int(parts[0]), int(parts[1]), float(parts[2])
        return round(h * 3600 + m * 60 + s, 3)
    if len(parts) == 2:
        m, s = int(parts[0]), float(parts[1])
        return round(m * 60 + s, 3)
    return 0.0


def format_srt_timestamp(seconds: float) -> str:
    ms = int(round(max(0.0, seconds) * 1000))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{milli:03d}"


def parse_srt_or_vtt(content: str) -> list[dict]:
    """Parse SRT or WebVTT content into a list of {start_time, end_time, text}."""
    text = content.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    # Remove WEBVTT header if present
    text = re.sub(r"^WEBVTT[^\n]*\n+", "", text.strip())
    blocks = re.split(r"\n{2,}", text.strip())
    entries: list[dict] = []
    time_re = re.compile(r"(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})")
    for block in blocks:
        lines = [ln.strip() for ln in block.split("\n") if ln.strip()]
        if not lines:
            continue
        ts_idx = None
        m = None
        for i, ln in enumerate(lines):
            match = time_re.search(ln)
            if match:
                ts_idx = i
                m = match
                break
        if ts_idx is None or m is None:
            continue
        start = _parse_timestamp(m.group(1))
        end = _parse_timestamp(m.group(2))
        body = "\n".join(lines[ts_idx + 1:]).strip()
        if body and end > start:
            entries.append({"start_time": start, "end_time": end, "text": body})
    return entries


def export_srt(subtitles: list) -> str:
    lines: list[str] = []
    for idx, sub in enumerate(sorted(subtitles, key=lambda x: x.start_time), start=1):
        lines.append(str(idx))
        lines.append(f"{format_srt_timestamp(sub.start_time)} --> {format_srt_timestamp(sub.end_time)}")
        lines.append(sub.text.strip())
        lines.append("")
    return "\n".join(lines)

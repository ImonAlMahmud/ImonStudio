import React from "react";
import { applyEasing } from "../engine/animationEngine";

const FONT = "'Plus Jakarta Sans', 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif";
const MONO = "'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace";

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function springPop(localTime: number, delay: number, dur = 0.42): number {
  const raw = clamp01((localTime - delay) / dur);
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  // Slight overshoot spring curve
  const s = applyEasing(raw, "easeOut");
  const overshoot = Math.sin(raw * Math.PI) * 0.08 * (1 - raw);
  return Math.min(1.08, s + overshoot);
}

/** Crisp inline SVG icon set (FontAwesome-style vector paths, zero external font dependency). */
export const SaaSIcon: React.FC<{ name: string; size: number; color: string }> = ({
  name,
  size,
  color,
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: color,
    strokeWidth: 2.1,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    style: { flexShrink: 0, display: "block" },
  };
  switch (name) {
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "ban":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m4.9 4.9 14.2 14.2" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common}>
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 14" />
        </svg>
      );
    case "bolt":
      return (
        <svg {...common}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );
    case "code":
      return (
        <svg {...common}>
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      );
    case "printer":
      return (
        <svg {...common}>
          <polyline points="6 9 6 2 18 2 18 9" />
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
          <rect x="6" y="14" width="12" height="8" />
        </svg>
      );
    case "image":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      );
    case "inbox":
      return (
        <svg {...common}>
          <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
          <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      );
    case "sliders":
      return (
        <svg {...common}>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
  }
};

export interface SaaSWidgetProps {
  style: Record<string, any>;
  localTime: number;
  scaleFactor: number;
  width: number;
  height: number;
}

export const SaaSWidgetRenderer: React.FC<SaaSWidgetProps> = ({
  style,
  localTime,
  scaleFactor,
  width,
  height,
}) => {
  const s = scaleFactor;
  const widget = style.widgetType || "pill_strip";

  // 1. Animated Front-Desk Intake Monitor (Scene 1)
  if (widget === "intake_monitor") {
    const rows = [
      {
        delay: 0.65,
        icon: "ban",
        iconColor: "#ef4444",
        iconBg: "rgba(239,68,68,0.14)",
        title: "fake99@tempmail.xyz",
        sub: "Disposable email spam Â· Ghost appointment",
        tag: "SPAM",
        tagColor: "#dc2626",
        tagBg: "#fee2e2",
        strike: true,
      },
      {
        delay: 1.75,
        icon: "lock",
        iconColor: "#f59e0b",
        iconBg: "rgba(245,158,11,0.15)",
        title: "\"Create password to book\"",
        sub: "42% of patients abandon forced registration",
        tag: "DROP-OFF",
        tagColor: "#b45309",
        tagBg: "#fef3c7",
        strike: false,
      },
      {
        delay: 2.85,
        icon: "alert",
        iconColor: "#ef4444",
        iconBg: "rgba(239,68,68,0.14)",
        title: "Bot flood Â· 18 fake serials/hr",
        sub: "Front desk overwhelmed with unverified slots",
        tag: "BLOCKED",
        tagColor: "#dc2626",
        tagBg: "#fee2e2",
        strike: false,
      },
    ];
    const issueCount = rows.filter((r) => localTime >= r.delay).length;
    const badgeScale = springPop(localTime, 0.25, 0.35);

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "rgba(255,255,255,0.95)",
          borderRadius: 22 * s,
          border: `${1.5 * s}px solid rgba(15,23,42,0.08)`,
          boxShadow: `0 ${24 * s}px ${56 * s}px rgba(15,23,42,0.16)`,
          padding: `${20 * s}px ${22 * s}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: FONT,
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 * s }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 * s }}>
            <div
              style={{
                width: 10 * s,
                height: 10 * s,
                borderRadius: "50%",
                background: "#ef4444",
                boxShadow: `0 0 ${10 * s}px rgba(239,68,68,0.65)`,
              }}
            />
            <span style={{ fontSize: 16 * s, fontWeight: 800, color: "#0f172a" }}>
              Front-Desk Intake Monitor
            </span>
          </div>
          <span
            style={{
              fontSize: 11.5 * s,
              fontWeight: 800,
              color: "#dc2626",
              background: "#fee2e2",
              padding: `${4 * s}px ${10 * s}px`,
              borderRadius: 99,
              transform: `scale(${badgeScale})`,
            }}
          >
            {issueCount} {issueCount === 1 ? "ISSUE" : "ISSUES"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 * s, flex: 1, justifyContent: "center" }}>
          {rows.map((r, i) => {
            const p = applyEasing(clamp01((localTime - r.delay) / 0.42), "easeOut");
            const strikeP = r.strike ? clamp01((localTime - (r.delay + 0.45)) / 0.35) : 0;
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12 * s,
                  padding: `${11 * s}px ${14 * s}px`,
                  borderRadius: 14 * s,
                  background: "#f8fafc",
                  border: `${1 * s}px solid #e2e8f0`,
                  opacity: p,
                  transform: `translateX(${(1 - p) * 26 * s}px)`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 11 * s, minWidth: 0 }}>
                  <div
                    style={{
                      width: 34 * s,
                      height: 34 * s,
                      borderRadius: 10 * s,
                      background: r.iconBg,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <SaaSIcon name={r.icon} size={17 * s} color={r.iconColor} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 14.5 * s,
                        fontWeight: 700,
                        color: "#0f172a",
                        position: "relative",
                        display: "inline-block",
                      }}
                    >
                      {r.title}
                      {r.strike && strikeP > 0 && (
                        <span
                          style={{
                            position: "absolute",
                            left: 0,
                            top: "52%",
                            height: 2 * s,
                            width: `${strikeP * 100}%`,
                            background: "#ef4444",
                          }}
                        />
                      )}
                    </div>
                    <div style={{ fontSize: 11.5 * s, color: "#64748b", marginTop: 2 * s }}>{r.sub}</div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 10.5 * s,
                    fontWeight: 800,
                    color: r.tagColor,
                    background: r.tagBg,
                    padding: `${4 * s}px ${9 * s}px`,
                    borderRadius: 8 * s,
                    flexShrink: 0,
                  }}
                >
                  {r.tag}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 2. Animated 6-Digit Email OTP Card (Scene 3)
  if (widget === "otp_card") {
    const digits = ["4", "8", "2", "9", "1", "0"];
    const emailP = applyEasing(clamp01((localTime - 0.15) / 0.35), "easeOut");
    const verifiedP = springPop(localTime, 1.55, 0.4);

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "rgba(255,255,255,0.97)",
          borderRadius: 20 * s,
          border: `${1.5 * s}px solid rgba(13,148,136,0.28)`,
          boxShadow: `0 ${22 * s}px ${52 * s}px rgba(15,23,42,0.22)`,
          padding: `${18 * s}px ${22 * s}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: FONT,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 * s }}>
            <div
              style={{
                width: 30 * s,
                height: 30 * s,
                borderRadius: 9 * s,
                background: "rgba(13,148,136,0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SaaSIcon name="mail" size={16 * s} color="#0d9488" />
            </div>
            <span style={{ fontSize: 15 * s, fontWeight: 800, color: "#0f172a" }}>Verify Email OTP</span>
          </div>
          <span
            style={{
              fontSize: 11 * s,
              fontWeight: 800,
              color: verifiedP > 0.2 ? "#047857" : "#0d9488",
              background: verifiedP > 0.2 ? "#d1fae5" : "#ccfbf1",
              padding: `${4 * s}px ${10 * s}px`,
              borderRadius: 99,
            }}
          >
            {verifiedP > 0.2 ? "VERIFIED âœ“" : "SENT TO EMAIL"}
          </span>
        </div>

        <div
          style={{
            fontSize: 12 * s,
            color: "#475569",
            background: "#f1f5f9",
            padding: `${6 * s}px ${12 * s}px`,
            borderRadius: 9 * s,
            opacity: emailP,
            transform: `translateY(${(1 - emailP) * 8 * s}px)`,
          }}
        >
          patient.rahim@gmail.com Â· 6-digit code
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 * s }}>
          {digits.map((d, i) => {
            const dDelay = 0.4 + i * 0.14;
            const dp = springPop(localTime, dDelay, 0.26);
            const active = localTime >= dDelay;
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 50 * s,
                  borderRadius: 11 * s,
                  background: active ? "#f0fdfa" : "#f8fafc",
                  border: `${2 * s}px solid ${active ? "#0d9488" : "#cbd5e1"}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 22 * s,
                  fontWeight: 800,
                  color: "#0f172a",
                  transform: `scale(${active ? Math.max(0.75, dp) : 0.92})`,
                }}
              >
                {active ? d : ""}
              </div>
            );
          })}
        </div>

        <div
          style={{
            background: "linear-gradient(90deg, #0d9488, #059669)",
            color: "#ffffff",
            borderRadius: 11 * s,
            padding: `${10 * s}px ${14 * s}px`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8 * s,
            fontSize: 13 * s,
            fontWeight: 700,
            opacity: clamp01(verifiedP),
            transform: `scale(${0.92 + 0.08 * clamp01(verifiedP)})`,
          }}
        >
          <SaaSIcon name="check" size={15 * s} color="#ffffff" />
          <span>Serial #MH-204 Confirmed Â· No Password</span>
        </div>
      </div>
    );
  }

  // 3. Animated 6-Layer Anti-Spam Checklist (Scene 6)
  if (widget === "security_checklist") {
    const checks = [
      { label: "350+ Disposable Emails Blocked", delay: 0.35 },
      { label: "Live DNS MX Record Check", delay: 0.85 },
      { label: "11-Digit Mobile + Duplicate Lock", delay: 1.35 },
      { label: "IP Rate Limits + Honeypot + Math Captcha", delay: 1.85 },
    ];
    const doneCount = checks.filter((c) => localTime >= c.delay + 0.2).length;
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "linear-gradient(160deg, rgba(15,23,42,0.95) 0%, rgba(10,18,32,0.97) 100%)",
          borderRadius: 20 * s,
          border: `${1.5 * s}px solid rgba(16,185,129,0.38)`,
          boxShadow: `0 ${22 * s}px ${54 * s}px rgba(0,0,0,0.48)`,
          padding: `${18 * s}px ${20 * s}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: FONT,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 * s }}>
            <SaaSIcon name="shield" size={19 * s} color="#10b981" />
            <span style={{ fontSize: 15.5 * s, fontWeight: 800, color: "#f8fafc" }}>
              6-Layer Anti-Spam
            </span>
          </div>
          <span
            style={{
              fontSize: 11 * s,
              fontWeight: 800,
              color: "#34d399",
              background: "rgba(16,185,129,0.16)",
              padding: `${4 * s}px ${10 * s}px`,
              borderRadius: 99,
            }}
          >
            {doneCount}/4 ACTIVE
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 9 * s, flex: 1, justifyContent: "center" }}>
          {checks.map((c, i) => {
            const p = applyEasing(clamp01((localTime - c.delay) / 0.35), "easeOut");
            const checked = localTime >= c.delay + 0.18;
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10 * s,
                  padding: `${9 * s}px ${12 * s}px`,
                  borderRadius: 11 * s,
                  background: "rgba(30,41,59,0.75)",
                  border: `${1 * s}px solid ${checked ? "rgba(16,185,129,0.35)" : "rgba(148,163,184,0.16)"}`,
                  opacity: p,
                  transform: `translateX(${(1 - p) * 20 * s}px)`,
                }}
              >
                <div
                  style={{
                    width: 22 * s,
                    height: 22 * s,
                    borderRadius: "50%",
                    background: checked ? "rgba(16,185,129,0.22)" : "rgba(148,163,184,0.15)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <SaaSIcon name="check" size={13 * s} color={checked ? "#34d399" : "#64748b"} />
                </div>
                <span style={{ fontSize: 13 * s, fontWeight: 600, color: "#e2e8f0" }}>{c.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 4. Animated Role / Feature Card (Scene 7)
  if (widget === "role_card") {
    const title = style.title || "Appointment Manager";
    const badge = style.badge || "FRONT-DESK";
    const accent = style.accent || "#0d9488";
    const items: Array<{ icon: string; title: string; sub: string }> = style.items || [];
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "rgba(255,255,255,0.96)",
          borderRadius: 22 * s,
          border: `${1.5 * s}px solid rgba(15,23,42,0.08)`,
          boxShadow: `0 ${22 * s}px ${54 * s}px rgba(15,23,42,0.15)`,
          padding: `${22 * s}px ${24 * s}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: FONT,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 18 * s, fontWeight: 800, color: "#0f172a" }}>{title}</span>
          <span
            style={{
              fontSize: 11 * s,
              fontWeight: 800,
              color: accent,
              background: `${accent}18`,
              padding: `${5 * s}px ${11 * s}px`,
              borderRadius: 99,
            }}
          >
            {badge}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 11 * s, flex: 1, justifyContent: "center" }}>
          {items.map((it, i) => {
            const p = applyEasing(clamp01((localTime - (0.3 + i * 0.45)) / 0.38), "easeOut");
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12 * s,
                  padding: `${12 * s}px ${14 * s}px`,
                  borderRadius: 13 * s,
                  background: "#f8fafc",
                  border: `${1 * s}px solid #e2e8f0`,
                  opacity: p,
                  transform: `translateY(${(1 - p) * 14 * s}px)`,
                }}
              >
                <div
                  style={{
                    width: 34 * s,
                    height: 34 * s,
                    borderRadius: 10 * s,
                    background: `${accent}18`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <SaaSIcon name={it.icon || "check"} size={17 * s} color={accent} />
                </div>
                <div>
                  <div style={{ fontSize: 14.5 * s, fontWeight: 700, color: "#0f172a" }}>{it.title}</div>
                  <div style={{ fontSize: 12 * s, color: "#64748b", marginTop: 2 * s }}>{it.sub}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 5. Animated Pill Strip / Feature Dock (Scenes 2, 5, 7, 8)
  if (widget === "pill_strip") {
    const items: Array<{ icon: string; title: string; sub?: string; color?: string }> = style.items || [];
    const dark = Boolean(style.dark);
    const stagger = Number(style.stagger ?? 0.35);
    const baseDelay = Number(style.baseDelay ?? 0.25);

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "stretch",
          justifyContent: "space-between",
          gap: 14 * s,
          fontFamily: FONT,
          boxSizing: "border-box",
        }}
      >
        {items.map((it, i) => {
          const p = springPop(localTime, baseDelay + i * stagger, 0.38);
          const col = it.color || (dark ? "#38bdf8" : "#0d9488");
          return (
            <div
              key={i}
              style={{
                flex: 1,
                background: dark ? "rgba(15,23,42,0.92)" : "rgba(255,255,255,0.96)",
                border: `${1.5 * s}px solid ${dark ? "rgba(56,189,248,0.28)" : "rgba(15,23,42,0.08)"}`,
                borderRadius: 16 * s,
                boxShadow: dark
                  ? `0 ${14 * s}px ${36 * s}px rgba(0,0,0,0.42)`
                  : `0 ${14 * s}px ${34 * s}px rgba(15,23,42,0.12)`,
                padding: `${12 * s}px ${16 * s}px`,
                display: "flex",
                alignItems: "center",
                gap: 12 * s,
                opacity: clamp01(p),
                transform: `translateY(${(1 - clamp01(p)) * 16 * s}px) scale(${0.9 + 0.1 * p})`,
              }}
            >
              <div
                style={{
                  width: 38 * s,
                  height: 38 * s,
                  borderRadius: 11 * s,
                  background: `${col}20`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <SaaSIcon name={it.icon || "check"} size={19 * s} color={col} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 15 * s,
                    fontWeight: 800,
                    color: dark ? "#f8fafc" : "#0f172a",
                    lineHeight: 1.2,
                  }}
                >
                  {it.title}
                </div>
                {it.sub && (
                  <div
                    style={{
                      fontSize: 12 * s,
                      color: dark ? "#94a3b8" : "#64748b",
                      marginTop: 3 * s,
                      lineHeight: 1.2,
                    }}
                  >
                    {it.sub}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // 6. Animated Weekly Leave Auto-Lock Widget (Scene 4)
  if (widget === "leave_lock") {
    const days = [
      { day: "Mon", status: "OPEN", ok: true, delay: 0.3 },
      { day: "Tue", status: "OPEN", ok: true, delay: 0.55 },
      { day: "Wed", status: "OPEN", ok: true, delay: 0.8 },
      { day: "Thu", status: "LOCKED", ok: false, delay: 1.2 },
      { day: "Fri", status: "OPEN", ok: true, delay: 1.5 },
    ];
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "rgba(255,255,255,0.96)",
          borderRadius: 18 * s,
          border: `${1.5 * s}px solid rgba(225,29,72,0.22)`,
          boxShadow: `0 ${18 * s}px ${44 * s}px rgba(15,23,42,0.16)`,
          padding: `${14 * s}px ${18 * s}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          fontFamily: FONT,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 * s }}>
            <SaaSIcon name="calendar" size={16 * s} color="#e11d48" />
            <span style={{ fontSize: 14 * s, fontWeight: 800, color: "#0f172a" }}>
              Smart Leave Auto-Lock
            </span>
          </div>
          <span style={{ fontSize: 11 * s, fontWeight: 700, color: "#e11d48" }}>Real-time Roster</span>
        </div>
        <div style={{ display: "flex", gap: 8 * s }}>
          {days.map((d, i) => {
            const p = springPop(localTime, d.delay, 0.3);
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  padding: `${8 * s}px ${6 * s}px`,
                  borderRadius: 10 * s,
                  background: d.ok ? "#f0fdfa" : "#fff1f2",
                  border: `${1.5 * s}px solid ${d.ok ? "#0d9488" : "#e11d48"}`,
                  textAlign: "center",
                  opacity: clamp01(p),
                  transform: `scale(${0.85 + 0.15 * clamp01(p)})`,
                }}
              >
                <div style={{ fontSize: 12 * s, fontWeight: 800, color: "#0f172a" }}>{d.day}</div>
                <div
                  style={{
                    fontSize: 10 * s,
                    fontWeight: 800,
                    color: d.ok ? "#0d9488" : "#e11d48",
                    marginTop: 2 * s,
                  }}
                >
                  {d.status}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 7. Animated Mouse Cursor + Click Ripple (Scenes 3, 4, 5)
  if (widget === "cursor_click") {
    const moveP = applyEasing(clamp01((localTime - 0.15) / 0.85), "easeInOut");
    const clickTime = Number(style.clickTime ?? 1.15);
    const clickElapsed = localTime - clickTime;
    const isClicking = clickElapsed >= 0 && clickElapsed < 0.22;
    const rippleP = clickElapsed >= 0 ? clamp01(clickElapsed / 0.55) : 0;
    const startX = Number(style.startOffsetX ?? -120) * s;
    const startY = Number(style.startOffsetY ?? 70) * s;
    const cx = (1 - moveP) * startX + width * 0.5 * s;
    const cy = (1 - moveP) * startY + height * 0.5 * s;

    return (
      <div style={{ position: "relative", width: "100%", height: "100%", pointerEvents: "none" }}>
        {rippleP > 0 && rippleP < 1 && (
          <div
            style={{
              position: "absolute",
              left: cx,
              top: cy,
              width: (18 + rippleP * 48) * s,
              height: (18 + rippleP * 48) * s,
              borderRadius: "50%",
              border: `${2.5 * s}px solid #0d9488`,
              transform: "translate(-50%, -50%)",
              opacity: 1 - rippleP,
            }}
          />
        )}
        <svg
          width={34 * s}
          height={34 * s}
          viewBox="0 0 24 24"
          style={{
            position: "absolute",
            left: cx,
            top: cy,
            transform: `translate(-18%, -12%) scale(${isClicking ? 0.84 : 1})`,
            filter: `drop-shadow(0 ${4 * s}px ${8 * s}px rgba(0,0,0,0.35))`,
          }}
        >
          <path
            d="M4 2l15 10.5-6.5 1.5 3.5 6.5-2.6 1.4-3.5-6.5L5 20V2z"
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  // 8. Authentic WordPress Admin Queue (exact mh-admin.css + class-mh-appointments.php UI & live modal flow)
  if (widget === "admin_queue") {
    const modalOpen = localTime >= 1.15 && localTime < 2.35;
    const manualAdded = localTime >= 2.35;
    const spamBlocked = localTime >= 3.45;
    const rows = [
      {
        id: "MH-2026-0841",
        serial: "#11",
        patient: "Rahim Uddin Â· 01711-XXXXXX",
        doctor: "Dr. Azizur Rahman",
        mode: "Email OTP",
        status: "Confirmed",
        statusBg: "#dcfce7",
        statusCol: "#166534",
        delay: 0.35,
        isSpam: false,
      },
      {
        id: "MH-2026-0842",
        serial: "#12",
        patient: "Karim Mia Â· Walk-In Desk",
        doctor: "Dr. Abu Naser",
        mode: "Manual (No OTP)",
        status: "Confirmed",
        statusBg: "#dbeafe",
        statusCol: "#1e40af",
        delay: 2.35,
        isSpam: false,
      },
      {
        id: "MH-2026-0843",
        serial: "â€”",
        patient: "bot99@tempmail.xyz",
        doctor: "Dr. Abul Kalam",
        mode: "Suspect Bot",
        status: spamBlocked ? "Blacklisted âœ“" : "Block",
        statusBg: spamBlocked ? "#fee2e2" : "#BB1E35",
        statusCol: spamBlocked ? "#991b1b" : "#ffffff",
        delay: 0.75,
        isSpam: true,
      },
    ];

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#f0f0f1",
          borderRadius: 18 * s,
          border: `${1.5 * s}px solid rgba(15,23,42,0.14)`,
          boxShadow: `0 ${26 * s}px ${64 * s}px rgba(4,57,92,0.28)`,
          display: "flex",
          fontFamily: FONT,
          overflow: "hidden",
          boxSizing: "border-box",
          position: "relative",
        }}
      >
        {/* Authentic WordPress Left Sidebar */}
        <div
          style={{
            width: 170 * s,
            background: "#1d2327",
            color: "#f0f0f1",
            padding: `${14 * s}px 0`,
            display: "flex",
            flexDirection: "column",
            gap: 3 * s,
            flexShrink: 0,
            fontSize: 11.5 * s,
          }}
        >
          <div style={{ padding: `${4 * s}px ${14 * s}px ${10 * s}px`, color: "#94a3b8", fontSize: 10.5 * s, fontWeight: 700 }}>
            WP ADMIN
          </div>
          <div style={{ padding: `${7 * s}px ${14 * s}px`, color: "#cbd5e1" }}>Dashboard</div>
          <div style={{ padding: `${7 * s}px ${14 * s}px`, background: "#2271b1", color: "#ffffff", fontWeight: 700 }}>
            My Hospital
          </div>
          <div style={{ background: "#2c3338", padding: `${5 * s}px 0` }}>
            <div style={{ padding: `${4 * s}px ${18 * s}px`, color: "#ffffff", fontWeight: 700 }}>Appointments</div>
            <div style={{ padding: `${4 * s}px ${18 * s}px`, color: "#cbd5e1" }}>Doctors</div>
            <div style={{ padding: `${4 * s}px ${18 * s}px`, color: "#cbd5e1" }}>SMTP & Logs</div>
            <div style={{ padding: `${4 * s}px ${18 * s}px`, color: "#cbd5e1" }}>Feedback</div>
            <div style={{ padding: `${4 * s}px ${18 * s}px`, color: "#cbd5e1" }}>Settings</div>
          </div>
        </div>

        {/* Main .mh-admin-wrap Area */}
        <div style={{ flex: 1, padding: `${14 * s}px ${16 * s}px`, display: "flex", flexDirection: "column", gap: 10 * s, overflow: "hidden" }}>
          {/* .mh-hero-header */}
          <div
            style={{
              background: "linear-gradient(135deg, #04395C 0%, #0A4263 58%, #145A82 100%)",
              borderBottom: `${3.5 * s}px solid #BB1E35`,
              borderRadius: 12 * s,
              padding: `${12 * s}px ${16 * s}px`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: "#ffffff",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 * s }}>
              <div
                style={{
                  width: 34 * s,
                  height: 34 * s,
                  borderRadius: 9 * s,
                  background: "rgba(255,255,255,0.12)",
                  border: `${1 * s}px solid rgba(255,255,255,0.22)`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SaaSIcon name="calendar" size={18 * s} color="#FF6B81" />
              </div>
              <div>
                <div style={{ fontSize: 15 * s, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 * s }}>
                  <span>Appointments Manager</span>
                  <span style={{ fontSize: 9.5 * s, background: "#BB1E35", padding: `${2 * s}px ${7 * s}px`, borderRadius: 99 }}>
                    v2.1.0
                  </span>
                </div>
                <div style={{ fontSize: 10.5 * s, color: "#CBD5E1" }}>Online OTP & Walk-In Queue</div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 7 * s }}>
              <span
                style={{
                  padding: `${6 * s}px ${11 * s}px`,
                  borderRadius: 8 * s,
                  background: "#BB1E35",
                  color: "#ffffff",
                  fontSize: 11 * s,
                  fontWeight: 700,
                  boxShadow: localTime >= 0.85 && localTime < 1.3 ? `0 0 ${16 * s}px rgba(255,107,129,0.9)` : undefined,
                }}
              >
                + Manual Appointment
              </span>
              <span
                style={{
                  padding: `${6 * s}px ${10 * s}px`,
                  borderRadius: 8 * s,
                  background: "rgba(255,255,255,0.14)",
                  border: `${1 * s}px solid rgba(255,255,255,0.28)`,
                  color: "#ffffff",
                  fontSize: 10.5 * s,
                  fontWeight: 600,
                }}
              >
                Export CSV
              </span>
              <span
                style={{
                  padding: `${6 * s}px ${10 * s}px`,
                  borderRadius: 8 * s,
                  background: "rgba(255,255,255,0.14)",
                  border: `${1 * s}px solid rgba(255,255,255,0.28)`,
                  color: "#ffffff",
                  fontSize: 10.5 * s,
                  fontWeight: 600,
                }}
              >
                Print Serial Sheet
              </span>
            </div>
          </div>

          {/* .mh-banner-success live toast */}
          {(manualAdded || spamBlocked) && (
            <div
              style={{
                background: "#ecfdf5",
                border: `${1 * s}px solid #6ee7b7`,
                borderLeft: `${4 * s}px solid #10b981`,
                borderRadius: 8 * s,
                padding: `${6 * s}px ${12 * s}px`,
                fontSize: 11 * s,
                color: "#065f46",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: 7 * s,
              }}
            >
              <SaaSIcon name="check" size={14 * s} color="#059669" />
              <span>
                {spamBlocked
                  ? "Blocked! Email & IP added to Anti-Spam Blacklist."
                  : "Manual Appointment Confirmed! Booking ID: MH-2026-0842 â€¢ Serial: #12"}
              </span>
            </div>
          )}

          {/* Appointments Table Card */}
          <div
            style={{
              flex: 1,
              background: "#ffffff",
              borderRadius: 12 * s,
              border: `${1 * s}px solid #e2e8f0`,
              padding: `${10 * s}px ${12 * s}px`,
              display: "flex",
              flexDirection: "column",
              gap: 7 * s,
              justifyContent: "center",
            }}
          >
            {rows.map((r, i) => {
              const p = applyEasing(clamp01((localTime - r.delay) / 0.35), "easeOut");
              if (p <= 0.01) return null;
              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: `${8 * s}px ${12 * s}px`,
                    borderRadius: 9 * s,
                    background: r.isSpam && spamBlocked ? "#fff1f2" : "#f8fafc",
                    border: `${1 * s}px solid ${r.isSpam && spamBlocked ? "#fecdd3" : "#e2e8f0"}`,
                    opacity: p,
                    transform: `translateY(${(1 - p) * 10 * s}px)`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 * s }}>
                    <span style={{ fontSize: 11 * s, fontWeight: 800, color: "#04395C", fontFamily: MONO }}>
                      {r.id}
                    </span>
                    <span style={{ fontSize: 10.5 * s, fontWeight: 800, color: "#BB1E35" }}>{r.serial}</span>
                    <div>
                      <div style={{ fontSize: 12 * s, fontWeight: 700, color: "#1e293b" }}>{r.patient}</div>
                      <div style={{ fontSize: 10.5 * s, color: "#64748b" }}>
                        {r.doctor} Â· {r.mode}
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 10.5 * s,
                      fontWeight: 700,
                      color: r.statusCol,
                      background: r.statusBg,
                      padding: `${4 * s}px ${10 * s}px`,
                      borderRadius: 7 * s,
                    }}
                  >
                    {r.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Manual Appointment Modal Overlay */}
        {modalOpen && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(4,57,92,0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 390 * s,
                background: "#ffffff",
                borderRadius: 14 * s,
                borderTop: `${4 * s}px solid #BB1E35`,
                boxShadow: `0 ${20 * s}px ${50 * s}px rgba(0,0,0,0.35)`,
                padding: `${16 * s}px ${18 * s}px`,
                display: "flex",
                flexDirection: "column",
                gap: 9 * s,
              }}
            >
              <div style={{ fontSize: 14 * s, fontWeight: 800, color: "#04395C" }}>
                + Manual Front-Desk Appointment
              </div>
              <div style={{ fontSize: 11.5 * s, background: "#f8fafc", padding: `${7 * s}px ${10 * s}px`, borderRadius: 8 * s, border: `${1 * s}px solid #cbd5e1`, color: "#0f172a" }}>
                Patient: <b>Karim Mia</b> Â· 01812-XXXXXX
              </div>
              <div style={{ fontSize: 11.5 * s, background: "#f8fafc", padding: `${7 * s}px ${10 * s}px`, borderRadius: 8 * s, border: `${1 * s}px solid #cbd5e1`, color: "#0f172a" }}>
                Doctor: <b>Dr. Abu Naser</b> Â· No OTP Required
              </div>
              <div style={{ alignSelf: "flex-end", background: "#BB1E35", color: "#ffffff", padding: `${6 * s}px ${14 * s}px`, borderRadius: 8 * s, fontSize: 11.5 * s, fontWeight: 700 }}>
                Confirm Walk-In Serial
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
};


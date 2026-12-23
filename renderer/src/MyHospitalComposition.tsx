import React from "react";
import {
  AbsoluteFill,
  Img,
  Sequence,
  Easing,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

// Brand palette (60-30-10 discipline from Motion Video Director §8)
const NAVY = "#0A4263";
const DEEP = "#041C2C";
const CRIMSON = "#BB1E35";
const CRIMSON_BRIGHT = "#E11D48";
const SKY = "#38BDF8";
const SURFACE = "#F6F8FA";
const INK = "#0F293A";
const MUTED = "#475569";

const FONT_UI = "'Plus Jakarta Sans', 'Inter', 'Segoe UI', system-ui, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Consolas', monospace";

const easeExpo = Easing.out(Easing.exp);
const easeCubic = Easing.out(Easing.cubic);

// ── Atmospheric Backdrop & Medical Grid ─────────────────────────────────────
const AmbientGlow: React.FC<{ color: string; x: string; y: string; size?: number; opacity?: number }> = ({
  color, x, y, size = 720, opacity = 0.28,
}) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 75) * 28;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: size,
        height: size,
        borderRadius: "50%",
        background: `radial-gradient(circle, ${color} 0%, transparent 70%)`,
        transform: `translate(-50%, -50%) translateY(${drift}px)`,
        opacity,
        pointerEvents: "none",
      }}
    />
  );
};

const MedicalGrid: React.FC<{ opacity?: number; dark?: boolean }> = ({ opacity = 0.08, dark = true }) => {
  const frame = useCurrentFrame();
  const shift = (frame * 0.28) % 48;
  const lineCol = dark ? `rgba(255,255,255,${opacity})` : `rgba(10,66,99,${opacity})`;
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `linear-gradient(to right, ${lineCol} 1px, transparent 1px), linear-gradient(to bottom, ${lineCol} 1px, transparent 1px)`,
        backgroundSize: "48px 48px",
        backgroundPosition: `${shift}px ${shift}px`,
        WebkitMaskImage: "radial-gradient(ellipse 80% 75% at 50% 50%, black 35%, transparent 100%)",
        pointerEvents: "none",
      }}
    />
  );
};

// ── Kinetic Typography: Per-word Blur-In (Motion Video Director §12) ────────
const KineticText: React.FC<{
  text: string;
  accentWord?: string;
  accentColor?: string;
  size: number;
  color?: string;
  delay?: number;
  stagger?: number;
  weight?: number;
  align?: "left" | "center" | "right";
  style?: React.CSSProperties;
}> = ({
  text,
  accentWord,
  accentColor = CRIMSON_BRIGHT,
  size,
  color = "#ffffff",
  delay = 0,
  stagger = 4,
  weight = 800,
  align = "center",
  style,
}) => {
  const frame = useCurrentFrame();
  const words = text.split(" ");
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
        gap: `0 ${Math.round(size * 0.26)}px`,
        fontFamily: FONT_UI,
        fontSize: size,
        fontWeight: weight,
        lineHeight: 1.12,
        letterSpacing: size >= 56 ? -2 : -0.8,
        color,
        ...style,
      }}
    >
      {words.map((word, idx) => {
        const start = delay + idx * stagger;
        const p = interpolate(frame, [start, start + 18], [0, 1], {
          easing: easeExpo,
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const blur = (1 - p) * 12;
        const ty = (1 - p) * 26;
        const isAccent = accentWord && word.toLowerCase().includes(accentWord.toLowerCase());
        return (
          <span
            key={`${word}-${idx}`}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${ty}px)`,
              filter: blur > 0.2 ? `blur(${blur}px)` : undefined,
              color: isAccent ? accentColor : color,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

// ── 2.5D Perspective Browser Frame (Motion Video Director §11) ──────────────
const BrowserFrame: React.FC<{
  src: string;
  width: number;
  height: number;
  zoomFrom?: number;
  zoomTo?: number;
  durationInFrames?: number;
  rotateY?: number;
  rotateX?: number;
  delay?: number;
  style?: React.CSSProperties;
}> = ({
  src, width, height, zoomFrom = 1, zoomTo = 1.06, durationInFrames = 300,
  rotateY = 0, rotateX = 0, delay = 0, style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 16, stiffness: 90 } });
  const scale = interpolate(frame, [0, durationInFrames], [zoomFrom, zoomTo], { extrapolateRight: "clamp" });
  const floatY = Math.sin(frame / 55) * 6;
  const rx = interpolate(enter, [0, 1], [rotateX + 6, rotateX]);
  const ry = interpolate(enter, [0, 1], [rotateY * 1.4, rotateY]);

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 18,
        overflow: "hidden",
        background: "#0b1220",
        boxShadow: "0 40px 100px rgba(4,28,44,0.34), 0 0 0 1px rgba(255,255,255,0.14)",
        display: "flex",
        flexDirection: "column",
        transform: `perspective(1500px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(${(1 - enter) * 54 + floatY}px) scale(${0.94 + 0.06 * enter})`,
        opacity: enter,
        ...style,
      }}
    >
      <div
        style={{
          height: 36,
          background: "linear-gradient(180deg, #162033, #0f172a)",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          padding: "0 14px",
          gap: 7,
          flexShrink: 0,
        }}
      >
        <div style={{ width: 11, height: 11, borderRadius: "50%", background: "#ff5f56" }} />
        <div style={{ width: 11, height: 11, borderRadius: "50%", background: "#ffbd2e" }} />
        <div style={{ width: 11, height: 11, borderRadius: "50%", background: "#27c93f" }} />
        <div
          style={{
            marginLeft: 14,
            padding: "3px 14px",
            borderRadius: 6,
            background: "rgba(255,255,255,0.06)",
            fontSize: 11,
            color: "#94a3b8",
            fontFamily: FONT_MONO,
          }}
        >
          my-hospital.local
        </div>
      </div>
      <div style={{ flex: 1, overflow: "hidden", background: "#fff" }}>
        <Img
          src={staticFile(`screenshots/${src}`)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "top center",
            transform: `scale(${scale})`,
            transformOrigin: "top center",
          }}
        />
      </div>
    </div>
  );
};

// ── Floating 2.5D Phone Mockup ──────────────────────────────────────────────
const PhoneFrame: React.FC<{
  src: string;
  width?: number;
  height?: number;
  delay?: number;
  rotateY?: number;
  style?: React.CSSProperties;
}> = ({ src, width = 310, height = 640, delay = 14, rotateY = -8, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 15, stiffness: 85 } });
  const floatY = Math.sin((frame + 20) / 50) * 7;
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 42,
        padding: 11,
        background: "linear-gradient(145deg, #1e293b, #020617)",
        boxShadow: "0 40px 90px rgba(0,0,0,0.42), inset 0 0 0 1px rgba(255,255,255,0.22)",
        transform: `perspective(1200px) rotateY(${rotateY}deg) translateY(${(1 - p) * 110 + floatY}px)`,
        opacity: p,
        ...style,
      }}
    >
      <div style={{ width: "100%", height: "100%", borderRadius: 31, overflow: "hidden", background: "#fff", position: "relative" }}>
        <Img
          src={staticFile(`screenshots/${src}`)}
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top center" }}
        />
      </div>
    </div>
  );
};

const FeaturePill: React.FC<{
  text: string;
  delay?: number;
  color?: string;
  border?: string;
  style?: React.CSSProperties;
}> = ({ text, delay = 0, color = CRIMSON, border = "rgba(255,255,255,0.18)", style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 14, stiffness: 120 } });
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "11px 22px",
        borderRadius: 999,
        background: color,
        border: `1px solid ${border}`,
        color: "#fff",
        fontFamily: FONT_UI,
        fontWeight: 700,
        fontSize: 20,
        letterSpacing: -0.2,
        boxShadow: "0 14px 36px rgba(0,0,0,0.22)",
        transform: `scale(${0.78 + 0.22 * p}) translateY(${(1 - p) * 18}px)`,
        opacity: p,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {text}
    </div>
  );
};

const SceneCaption: React.FC<{ text: string; light?: boolean }> = ({ text, light = false }) => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [4, 18], [0, 1], { easing: easeCubic, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        bottom: 30,
        left: "50%",
        transform: "translateX(-50%)",
        maxWidth: 1440,
        padding: "11px 26px",
        borderRadius: 12,
        background: light ? "rgba(15,41,58,0.88)" : "rgba(4,28,44,0.82)",
        backdropFilter: "blur(10px)",
        border: "1px solid rgba(255,255,255,0.14)",
        color: "#f8fafc",
        fontFamily: FONT_UI,
        fontSize: 24,
        fontWeight: 600,
        textAlign: "center",
        opacity: op,
        zIndex: 60,
      }}
    >
      {text}
    </div>
  );
};

// ── Scene 1: The Hook (0–240 frames | 0:00–0:04) ───────────────────────────
const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const lineW = interpolate(frame, [62, 130], [0, 620], {
    easing: easeExpo,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${NAVY} 0%, ${DEEP} 78%)`, fontFamily: FONT_UI }}>
      <AmbientGlow color={SKY} x="22%" y="25%" opacity={0.18} />
      <AmbientGlow color={CRIMSON} x="78%" y="72%" opacity={0.22} />
      <MedicalGrid opacity={0.07} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", padding: "0 140px" }}>
        <KineticText
          text="Patients hate creating accounts just for a serial."
          accentWord="accounts"
          accentColor="#38bdf8"
          size={72}
          delay={4}
          stagger={4}
        />
        <div style={{ marginTop: 34 }}>
          <KineticText
            text="Front desks drown in temp-mail spam."
            accentWord="spam"
            accentColor="#fb7185"
            size={50}
            color="#cbd5e1"
            weight={700}
            delay={42}
            stagger={4}
          />
        </div>
        <div
          style={{
            marginTop: 28,
            height: 6,
            width: lineW,
            borderRadius: 99,
            background: `linear-gradient(90deg, ${CRIMSON}, ${CRIMSON_BRIGHT})`,
            boxShadow: `0 0 24px ${CRIMSON_BRIGHT}`,
          }}
        />
      </AbsoluteFill>
      <SceneCaption text="Hospital websites shouldn't force patients through signups — or flood your front desk with fake spam bookings." />
    </AbsoluteFill>
  );
};

// ── Scene 2: Brand & Plugin Reveal (240–540 frames | 0:04–0:09) ────────────
const Scene2Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const card = spring({ frame, fps, config: { damping: 16, stiffness: 90 } });
  const tracking = interpolate(frame, [0, 32], [10, -2], { easing: easeExpo, extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: SURFACE, fontFamily: FONT_UI, alignItems: "center", justifyContent: "center" }}>
      <MedicalGrid opacity={0.05} dark={false} />
      <AmbientGlow color={NAVY} x="30%" y="35%" opacity={0.08} />
      <AmbientGlow color={CRIMSON} x="72%" y="65%" opacity={0.09} />
      <div
        style={{
          background: "#fff",
          borderRadius: 32,
          padding: "68px 104px",
          boxShadow: "0 40px 110px rgba(10,66,99,0.14), 0 0 0 1px rgba(15,41,58,0.06)",
          textAlign: "center",
          transform: `translateY(${(1 - card) * 52}px) scale(${0.92 + 0.08 * card})`,
          opacity: card,
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              background: `linear-gradient(135deg, ${NAVY}, ${DEEP})`,
              display: "grid",
              placeItems: "center",
              color: "#fff",
              fontSize: 38,
              fontWeight: 900,
              boxShadow: "0 14px 30px rgba(10,66,99,0.3)",
            }}
          >
            +
          </div>
          <span style={{ fontSize: 82, fontWeight: 900, color: INK, letterSpacing: tracking }}>My Hospital</span>
          <span style={{ background: CRIMSON, color: "#fff", fontSize: 26, fontWeight: 800, padding: "8px 20px", borderRadius: 999 }}>
            v2.1.0
          </span>
        </div>
        <div style={{ marginTop: 22, fontSize: 31, fontWeight: 600, color: MUTED }}>
          Theme-Agnostic WordPress Hospital Core Plugin
        </div>
        <div style={{ marginTop: 44, display: "flex", gap: 18, justifyContent: "center" }}>
          <FeaturePill text="12 Universal Shortcodes" delay={24} color={NAVY} />
          <FeaturePill text="7 Native Divi Modules" delay={36} color={NAVY} />
          <FeaturePill text="6-Layer Anti-Spam" delay={48} color={CRIMSON} />
        </div>
      </div>
      <SceneCaption text="Meet My Hospital v2.1.0 — a complete, theme-agnostic WordPress core built for real clinical operations." light />
    </AbsoluteFill>
  );
};

// ── Scene 3: Passwordless Email-OTP Booking (540–1020 frames | 0:09–0:17) ──
const Scene3Booking: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: SURFACE, fontFamily: FONT_UI }}>
      <MedicalGrid opacity={0.04} dark={false} />
      <div style={{ position: "absolute", top: 48, left: 82 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: CRIMSON, letterSpacing: 2.5 }}>PASSWORDLESS WORKFLOW</div>
        <KineticText text="Email-OTP Booking Wizard" size={48} color={INK} align="left" delay={2} />
      </div>
      <BrowserFrame
        src="02-booking-wizard.png"
        width={1180}
        height={670}
        zoomFrom={1}
        zoomTo={1.06}
        durationInFrames={480}
        rotateY={6}
        rotateX={2}
        style={{ position: "absolute", left: 80, top: 168 }}
      />
      <PhoneFrame
        src="10-mobile-booking.png"
        width={325}
        height={665}
        delay={24}
        rotateY={-10}
        style={{ position: "absolute", right: 112, top: 152 }}
      />
      <div style={{ position: "absolute", left: 82, bottom: 108, display: "flex", gap: 14 }}>
        <FeaturePill text="Department Icons & Doctor Photos" delay={34} color={NAVY} />
        <FeaturePill text="No Password • 6-Digit Email OTP" delay={52} color={CRIMSON} />
        <FeaturePill text="Instant Booking ID & Serial #" delay={70} color={NAVY} />
      </div>
      <SceneCaption text="Patients pick a department or doctor, choose an open slot, and verify with a 6-digit Email OTP. Zero passwords, instant serial." light />
    </AbsoluteFill>
  );
};

// ── Scene 4: Doctor Directory & Leave Control (1020–1440 frames) ───────────
const Scene4Doctors: React.FC = () => {
  const frame = useCurrentFrame();
  const showDetail = frame >= 210;
  return (
    <AbsoluteFill style={{ background: SURFACE, fontFamily: FONT_UI }}>
      <MedicalGrid opacity={0.04} dark={false} />
      <div style={{ position: "absolute", top: 48, left: 82 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: CRIMSON, letterSpacing: 2.5 }}>SMART SCHEDULING</div>
        <div style={{ fontSize: 48, fontWeight: 900, color: INK, letterSpacing: -1 }}>
          {showDetail ? "Weekly Shifts & Auto-Locked Leave Dates" : "Searchable Doctors Directory"}
        </div>
      </div>
      {!showDetail ? (
        <BrowserFrame
          src="03-doctors-directory.png"
          width={1420}
          height={700}
          zoomFrom={1}
          zoomTo={1.05}
          durationInFrames={210}
          rotateX={2}
          style={{ position: "absolute", left: 250, top: 168 }}
        />
      ) : (
        <BrowserFrame
          src="04-doctor-detail-schedule.png"
          width={1420}
          height={700}
          zoomFrom={1.03}
          zoomTo={1.16}
          durationInFrames={210}
          rotateX={2}
          style={{ position: "absolute", left: 250, top: 168 }}
        />
      )}
      <div style={{ position: "absolute", right: 100, top: 62 }}>
        <FeaturePill text={showDetail ? "Off-Days → Not Available" : "Live Search & Filters"} delay={10} color={CRIMSON} />
      </div>
      <SceneCaption text="Searchable specialist profiles with live weekly shifts. Off-days and leave dates automatically lock as 'Not Available'." light />
    </AbsoluteFill>
  );
};

// ── Scene 5: Self-Service Tracking & Departments (1440–1860 frames) ────────
const Scene5Tracking: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: SURFACE, fontFamily: FONT_UI }}>
      <MedicalGrid opacity={0.04} dark={false} />
      <div style={{ position: "absolute", top: 48, left: 82 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: CRIMSON, letterSpacing: 2.5 }}>SELF-SERVICE PORTAL</div>
        <KineticText text="Track, Reschedule & Departments" size={48} color={INK} align="left" delay={2} />
      </div>
      <BrowserFrame
        src="06-departments-grid.png"
        width={940}
        height={555}
        rotateY={-8}
        rotateX={3}
        delay={18}
        style={{ position: "absolute", right: 80, top: 196 }}
      />
      <BrowserFrame
        src="05-track-appointment.png"
        width={1020}
        height={600}
        rotateY={7}
        rotateX={2}
        delay={4}
        style={{ position: "absolute", left: 80, top: 214 }}
      />
      <div style={{ position: "absolute", right: 98, bottom: 112, display: "flex", gap: 14 }}>
        <FeaturePill text="Track Status" delay={26} color={NAVY} />
        <FeaturePill text="Reschedule" delay={42} color={NAVY} />
        <FeaturePill text="Self-Cancel via OTP" delay={58} color={CRIMSON} />
      </div>
      <SceneCaption text="Patients can track, reschedule, or cancel anytime using just their Booking ID and OTP." light />
    </AbsoluteFill>
  );
};

// ── Scene 6: 6-Layer Security & Login (1860–2340 frames) ───────────────────
const SECURITY_LAYERS = [
  "350+ Temp-Mail Domains Blocked",
  "Live DNS MX Verification",
  "11-Digit Mobile Validation",
  "Duplicate Booking Lock",
  "IP Rate Limits & Honeypot",
  "Math Captcha on Login",
];

const Scene6Security: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 25% 40%, ${NAVY} 0%, ${DEEP} 78%)`, fontFamily: FONT_UI }}>
      <AmbientGlow color={CRIMSON} x="82%" y="48%" opacity={0.28} />
      <MedicalGrid opacity={0.06} />
      <div style={{ position: "absolute", top: 48, left: 82 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: "#fda4af", letterSpacing: 2.5 }}>HARDENED PROTECTION</div>
        <KineticText text="6-Layer Anti-Spam & Login Portal" accentWord="6-Layer" accentColor="#fb7185" size={48} align="left" delay={2} />
      </div>
      <BrowserFrame
        src="01-login-portal.png"
        width={880}
        height={545}
        rotateY={6}
        delay={8}
        style={{ position: "absolute", left: 80, top: 184 }}
      />
      <PhoneFrame
        src="09-mobile-login.png"
        width={255}
        height={520}
        delay={24}
        rotateY={-6}
        style={{ position: "absolute", left: 992, top: 198 }}
      />
      <div style={{ position: "absolute", right: 72, top: 186, width: 540, display: "flex", flexDirection: "column", gap: 14 }}>
        {SECURITY_LAYERS.map((txt, i) => {
          const p = spring({ frame: Math.max(0, frame - 26 - i * 16), fps, config: { damping: 14, stiffness: 120 } });
          return (
            <div
              key={txt}
              style={{
                background: "linear-gradient(90deg, rgba(187,30,53,0.95), rgba(159,18,57,0.9))",
                border: "1px solid rgba(255,255,255,0.16)",
                color: "#fff",
                padding: "14px 22px",
                borderRadius: 14,
                fontSize: 22,
                fontWeight: 700,
                boxShadow: "0 12px 30px rgba(0,0,0,0.3)",
                transform: `translateX(${(1 - p) * 60}px)`,
                opacity: p,
              }}
            >
              ✓ &nbsp;{i + 1}. {txt}
            </div>
          );
        })}
      </div>
      <SceneCaption text="Six layers of anti-spam stop disposable emails, fake numbers, and bot floods — plus a branded login portal with Honeypot & Math Captcha." />
    </AbsoluteFill>
  );
};

// ── Scene 7: Front-Desk Operations & Role Isolation (2340–2760 frames) ─────
const Scene7Roles: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const leftP = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 15 } });
  const rightP = spring({ frame: Math.max(0, frame - 26), fps, config: { damping: 15 } });
  return (
    <AbsoluteFill style={{ background: SURFACE, fontFamily: FONT_UI, alignItems: "center", justifyContent: "center", padding: 90 }}>
      <MedicalGrid opacity={0.04} dark={false} />
      <KineticText text="Front-Desk Operations & Role Isolation" size={52} color={INK} delay={2} style={{ marginBottom: 46 }} />
      <div style={{ display: "flex", gap: 40, width: "100%", maxWidth: 1540 }}>
        <div
          style={{
            flex: 1,
            background: "#fff",
            borderRadius: 26,
            padding: 46,
            borderTop: `8px solid ${NAVY}`,
            boxShadow: "0 26px 70px rgba(10,66,99,0.12)",
            transform: `translateY(${(1 - leftP) * 44}px)`,
            opacity: leftP,
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 800, color: NAVY, marginBottom: 24 }}>Appointment Manager</div>
          {["+ Manual Walk-in / Phone Booking", "Filtered UTF-8 CSV Export", "A4 Print Serial Sheet", "Zero Access to Site Settings"].map((item) => (
            <div key={item} style={{ fontSize: 25, color: INK, marginBottom: 18, fontWeight: 600 }}>• {item}</div>
          ))}
        </div>
        <div
          style={{
            flex: 1,
            background: `linear-gradient(145deg, ${NAVY}, ${DEEP})`,
            borderRadius: 26,
            padding: 46,
            borderTop: `8px solid ${CRIMSON}`,
            boxShadow: "0 26px 70px rgba(5,37,58,0.28)",
            transform: `translateY(${(1 - rightP) * 44}px)`,
            opacity: rightP,
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 800, color: "#fff", marginBottom: 24 }}>Administrator Only</div>
          {["1-Click Spam Block", "Encrypted SMTP & Settings", "Security & Rate-Limit Rules", "Full Audit Control"].map((item) => (
            <div key={item} style={{ fontSize: 25, color: "#e0f2fe", marginBottom: 18, fontWeight: 600 }}>✓ {item}</div>
          ))}
        </div>
      </div>
      <SceneCaption text="Receptionists get a locked-down Appointment Manager role — fast walk-in booking, CSV exports, and A4 OPD serial sheets." light />
    </AbsoluteFill>
  );
};

// ── Scene 8: AI Agent Ready & Ecosystem (2760–3180 frames) ─────────────────
const TERMINAL_LINES = [
  "GET /llms.txt → 200 OK",
  "Accept: text/markdown → text/markdown",
  "/.well-known/api-catalog → 200 OK",
  "/.well-known/mcp/server-card.json → 200 OK",
  "OpenAPI 3.1 + Schema.org JSON-LD → READY",
];

const Scene8Ecosystem: React.FC = () => {
  const frame = useCurrentFrame();
  const showContact = frame >= 210;
  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 70% 40%, #0f172a 0%, ${DEEP} 80%)`, fontFamily: FONT_UI }}>
      <AmbientGlow color={SKY} x="25%" y="50%" opacity={0.2} />
      <MedicalGrid opacity={0.05} />
      <div style={{ position: "absolute", top: 48, left: 82 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: SKY, letterSpacing: 2.5 }}>AI AGENT READY</div>
        <KineticText text="Complete Clinical Ecosystem" accentWord="Ecosystem" accentColor={SKY} size={48} align="left" delay={2} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 196,
          width: 780,
          padding: 38,
          borderRadius: 20,
          background: "#070b12",
          border: "1px solid rgba(56,189,248,0.28)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.45)",
          fontFamily: FONT_MONO,
          fontSize: 22,
          color: "#4ade80",
          lineHeight: 2.0,
        }}
      >
        <div style={{ color: SKY, fontWeight: 700, marginBottom: 14 }}>$ IsItAgentReady.com — PASS</div>
        {TERMINAL_LINES.map((ln, idx) => {
          const op = interpolate(frame, [16 + idx * 18, 30 + idx * 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
          return <div key={ln} style={{ opacity: op }}>{ln}</div>;
        })}
      </div>
      <BrowserFrame
        src={showContact ? "08-contact-form.png" : "07-photo-gallery.png"}
        width={915}
        height={560}
        rotateY={-6}
        style={{ position: "absolute", right: 75, top: 184 }}
      />
      <SceneCaption text="Plus encrypted SMTP, lightbox gallery, contact inbox, and full AI Agent Readiness out of the box." />
    </AbsoluteFill>
  );
};

// ── Scene 9: Outro & CTA (3180–3600 frames) ────────────────────────────────
const Scene9Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 14, stiffness: 80 } });
  const tracking = interpolate(frame, [0, 48], [14, -2], { easing: easeExpo, extrapolateRight: "clamp" });
  const fadeOut = interpolate(frame, [380, 420], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 45%, ${NAVY} 0%, ${DEEP} 80%)`,
        fontFamily: FONT_UI,
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        opacity: fadeOut,
      }}
    >
      <AmbientGlow color={SKY} x="35%" y="40%" opacity={0.22} />
      <AmbientGlow color={CRIMSON} x="68%" y="62%" opacity={0.24} />
      <MedicalGrid opacity={0.07} />
      <div style={{ transform: `scale(${0.92 + 0.08 * p})`, opacity: p }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 20 }}>
          <span style={{ fontSize: 92, fontWeight: 900, color: "#fff", letterSpacing: tracking }}>My Hospital</span>
          <span style={{ background: CRIMSON, color: "#fff", fontSize: 32, fontWeight: 800, padding: "10px 24px", borderRadius: 999 }}>
            v2.1.0
          </span>
        </div>
        <div style={{ marginTop: 26, fontSize: 36, color: "#bae6fd", fontWeight: 600 }}>
          Built for Real Hospitals. Ready for Humans & AI Agents.
        </div>
        <div style={{ marginTop: 52, fontSize: 28, color: "#fff", fontWeight: 700 }}>
          Mahmudur Rahman Imon • <span style={{ color: SKY }}>imonmrahman.com</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const MyHospitalVideo: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: DEEP }}>
      <Sequence from={0} durationInFrames={240}><Scene1Hook /></Sequence>
      <Sequence from={240} durationInFrames={300}><Scene2Reveal /></Sequence>
      <Sequence from={540} durationInFrames={480}><Scene3Booking /></Sequence>
      <Sequence from={1020} durationInFrames={420}><Scene4Doctors /></Sequence>
      <Sequence from={1440} durationInFrames={420}><Scene5Tracking /></Sequence>
      <Sequence from={1860} durationInFrames={480}><Scene6Security /></Sequence>
      <Sequence from={2340} durationInFrames={420}><Scene7Roles /></Sequence>
      <Sequence from={2760} durationInFrames={420}><Scene8Ecosystem /></Sequence>
      <Sequence from={3180} durationInFrames={420}><Scene9Outro /></Sequence>
    </AbsoluteFill>
  );
};

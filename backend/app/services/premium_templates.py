"""Premium templates in two looks: Aurora Light and Cinematic Dark (mesh-gradient backgrounds).

Each content blueprint is rendered once per look => 3 blueprints x 2 looks = 6 templates.
Scene backgrounds use {"type": "mesh", "look": "light|dark", "accent": ...} (see renderer/src/theme.ts).
"""
from __future__ import annotations

from app.services.template_service import _layer

PALETTE = {
    "light": dict(
        txt="#0b1020", soft="#475069", card="#ffffff", card_border="rgba(255,255,255,0.95)",
        shadow="0 2px 4px rgba(15,23,42,0.05), 0 18px 40px rgba(79,70,229,0.14), 0 50px 90px rgba(79,70,229,0.10)",
        chip_bg="#4f46e5", chip_txt="#ffffff", chip_border=0, accent="#6366f1", dot_txt="#ffffff",
        thumb="linear-gradient(135deg,#dbeafe,#e9d5ff 55%,#c7d2fe)", bgm="airy_corporate", sfx_look="light",
    ),
    "dark": dict(
        txt="#f8fafc", soft="#a5b4fc", card="#101a3a", card_border="rgba(148,163,255,0.25)",
        shadow="0 24px 60px rgba(0,0,0,0.55), 0 0 70px rgba(79,70,229,0.25)",
        chip_bg="rgba(99,102,241,0.35)", chip_txt="#c7d2fe", chip_border=1, accent="#818cf8", dot_txt="#0b1020",
        thumb="linear-gradient(135deg,#05070f,#1e1b4b 55%,#312e81)", bgm="cinematic_pulse", sfx_look="dark",
    ),
}


def _chip(p, text, x, y, w, t0, end, z=5, delay=0.1):
    return _layer(f"Chip {text[:12]}", "text", text, x, y, w, 58, t0, end, z,
                  {"fontSize": 22, "fontWeight": 700, "letterSpacing": 3, "color": p["chip_txt"],
                   "backgroundColor": p["chip_bg"], "borderRadius": 29, "padding": 10,
                   "borderWidth": p["chip_border"], "borderColor": "rgba(165,180,252,0.5)"},
                  {"entrance": {"preset": "popIn", "duration": 0.6, "delay": delay}})


def _headline(p, text, y, end, size=96, h=260, delay=0.25, w=1500):
    return _layer("Headline", "text", text, 960, y, w, h, 0, end, 4,
                  {"fontSize": size, "fontWeight": 700, "color": p["txt"], "lineHeight": 1.08, "letterSpacing": -3},
                  {"entrance": {"preset": "slideUp", "duration": 0.7, "delay": delay}})


def _sub(p, text, y, end, delay=0.7, size=36):
    return _layer("Subtitle", "text", text, 960, y, 1300, 70, 0, end, 3,
                  {"fontSize": size, "fontWeight": 400, "color": p["soft"]},
                  {"entrance": {"preset": "fadeIn", "duration": 0.7, "delay": delay}})


def _card(p, text, x, y, w, h, end, delay, z=2, name="Card", preset="slideUp"):
    return _layer(name, "rectangle", text, x, y, w, h, 0, end, z,
                  {"fill": p["card"], "borderColor": p["card_border"], "borderWidth": 1, "borderRadius": 28,
                   "shadow": p["shadow"], "color": p["txt"]},
                  {"entrance": {"preset": preset, "duration": 0.7, "delay": delay}})


def _scene(name, stype, dur, transition, look, narration, layers, accent="indigo"):
    return {"name": name, "scene_type": stype, "duration_seconds": dur, "transition": transition,
            "transition_duration": 0.6, "narration": narration,
            "background": {"type": "mesh", "look": look, "accent": accent}, "layers": layers}


# ---- scene kinds ---------------------------------------------------------------------------
def hook(p, look, d, chip, headline, sub, cards, narration, accent="indigo"):
    L = [_chip(p, chip, 960, 250, 560, 0, d), _headline(p, headline, 455, d), _sub(p, sub, 640, d)]
    xs = [350, 960, 1570]
    for i, c in enumerate(cards[:3]):
        L.append(_card(p, c, xs[i], 860, 470, 130, d, 1.0 + i * 0.15, name=f"Card {i + 1}"))
    return _scene("Opening Hook", "hook", d, "fade", look, narration, L, accent)


def problem(p, look, d, headline, pains, narration, accent="indigo"):
    L = [_headline(p, headline, 330, d, 88, 240)]
    pos = [(480, 640), (1440, 640), (700, 820), (1220, 820)]
    for i, t in enumerate(pains[:4]):
        L.append(_card(p, t, pos[i][0], pos[i][1], 470, 120, d, 0.9 + i * 0.2, name=f"Pain {i + 1}", preset="popIn"))
    return _scene("The Problem", "problem", d, "slide", look, narration, L, accent)


def feature(p, look, d, label, title, body, side_cards, narration, accent="indigo"):
    L = [
        _layer("Label", "text", label, 520, 340, 700, 48, 0, d, 4,
               {"fontSize": 22, "fontWeight": 700, "letterSpacing": 3, "color": p["accent"], "textAlign": "left"},
               {"entrance": {"preset": "fadeIn", "duration": 0.5, "delay": 0.1}}),
        _layer("Title", "text", title, 520, 500, 760, 230, 0, d, 4,
               {"fontSize": 72, "fontWeight": 700, "color": p["txt"], "textAlign": "left", "lineHeight": 1.08, "letterSpacing": -2},
               {"entrance": {"preset": "slideUp", "duration": 0.7, "delay": 0.2}}),
        _layer("Body", "text", body, 520, 690, 760, 140, 0, d, 3,
               {"fontSize": 30, "fontWeight": 400, "color": p["soft"], "textAlign": "left", "lineHeight": 1.4},
               {"entrance": {"preset": "fadeIn", "duration": 0.7, "delay": 0.6}}),
        _card(p, "", 1390, 540, 760, 560, d, 0.3, z=1, name="App Window", preset="slideLeft"),
    ]
    ys = [440, 560, 680]
    for i, c in enumerate(side_cards[:3]):
        L.append(_card(p, c, 1390, ys[i], 600, 90, d, 0.9 + i * 0.2, z=3, name=f"UI Row {i + 1}", preset="popIn"))
    return _scene("Feature", "feature", d, "zoom", look, narration, L, accent)


def steps(p, look, d, headline, items, narration, accent="indigo"):
    L = [_headline(p, headline, 230, d, 80, 200)]
    xs = [360, 960, 1560]
    for i, t in enumerate(items[:3]):
        L.append(_card(p, t, xs[i], 640, 500, 330, d, 0.6 + i * 0.35, name=f"Step {i + 1}"))
        L.append(_layer(f"Step {i + 1} Badge", "text", str(i + 1), xs[i], 520, 84, 84, 0, d, 5,
                        {"fontSize": 40, "fontWeight": 800, "color": p["chip_txt"], "backgroundColor": p["chip_bg"],
                         "borderRadius": 42, "textAlign": "center", "borderWidth": p["chip_border"],
                         "borderColor": "rgba(165,180,252,0.5)"},
                        {"entrance": {"preset": "popIn", "duration": 0.5, "delay": 0.8 + i * 0.35}}))
    return _scene("Steps", "steps", d, "slide", look, narration, L, accent)


def stat(p, look, d, big, caption, narration, accent="indigo"):
    L = [
        _layer("Big Stat", "text", big, 960, 450, 1200, 240, 0, d, 2,
               {"fontSize": 190, "fontWeight": 800, "color": p["accent"], "letterSpacing": -6},
               {"entrance": {"preset": "popIn", "duration": 0.7, "delay": 0.1}}),
        _layer("Caption", "text", caption, 960, 640, 1100, 80, 0, d, 3,
               {"fontSize": 44, "fontWeight": 500, "color": p["txt"]},
               {"entrance": {"preset": "fadeIn", "duration": 0.6, "delay": 0.5}}),
    ]
    return _scene("Social Proof", "stat", d, "blur", look, narration, L, accent)


def cta(p, look, d, headline, button, url, narration, accent="indigo"):
    L = [
        _headline(p, headline, 400, d, 92, 260),
        _layer("CTA Button", "text", button, 960, 650, 520, 96, 0, d, 5,
               {"fontSize": 32, "fontWeight": 700, "color": "#ffffff", "backgroundColor": "#4f46e5",
                "borderRadius": 24, "padding": 22, "textAlign": "center",
                "shadow": "0 18px 40px rgba(79,70,229,0.45)"},
               {"entrance": {"preset": "bounceIn", "duration": 0.7, "delay": 0.6}, "emphasis": {"preset": "pulse", "intensity": 0.4}}),
        _sub(p, url, 800, d, 1.0, 30),
    ]
    return _scene("Call to Action", "outro", d, "crossfade", look, narration, L, accent)


BLUEPRINTS = [
    dict(key="saas-promo", name="SaaS Promo", category="saas",
         description="Hook, problem, feature, social proof and CTA. Modern SaaS promo with glass cards.",
         build=lambda p, look: [
             hook(p, look, 5, "INTRODUCING FLOWDESK", "Run your whole team\nfrom one calm workspace",
                  "Plan, automate and ship together. No more tab chaos.",
                  ["Missed lead opportunity", "Campaign finished", "Invoice paid  ·  $2,480"],
                  "Meet Flowdesk. Run your whole team from one calm workspace."),
             problem(p, look, 4, "Too many tools.\nToo little time.",
                     ["Leads slipping away", "Manual weekly reports", "Files in five places", "Slow hand-offs"],
                     "Most teams juggle a dozen tools, and things slip through the cracks."),
             feature(p, look, 5, "AUTOMATION", "Set it once.\nLet it run.", "Build workflows in minutes and watch routine work disappear.",
                     ["Lead assigned to Sam", "Report sent to 12 people", "Task marked complete"],
                     "Build automations in minutes and let routine work run itself."),
             stat(p, look, 4, "10,000+", "teams ship faster every day",
                  "Over ten thousand teams already ship faster with Flowdesk."),
             cta(p, look, 4, "Ready to get started?", "Start Free Trial  →", "flowdesk.app  ·  No credit card needed",
                 "Start your free trial today."),
         ]),
    dict(key="saas-tutorial", name="SaaS Tutorial", category="education",
         description="Step-by-step product tutorial: intro, 3 numbered steps, result and wrap-up.",
         build=lambda p, look: [
             hook(p, look, 4, "QUICK TUTORIAL", "Automate your weekly report\nin 3 simple steps", "It takes less than two minutes.",
                  [], "In this quick tutorial you will automate your weekly report in three simple steps."),
             steps(p, look, 7, "Here is how it works",
                   ["Connect your data source", "Choose a report template", "Schedule and share"],
                   "First connect your data source. Then choose a template. Finally schedule and share it."),
             feature(p, look, 5, "RESULT", "Reports that\nsend themselves", "Your team gets fresh numbers every Monday morning.",
                     ["Report generated", "Sent to 12 people", "Next run: Monday 9:00"],
                     "That's it. Your report now generates and sends itself every Monday."),
             cta(p, look, 4, "Try it yourself", "Open the Dashboard  →", "flowdesk.app/tutorials",
                 "Give it a try, and explore more tutorials on our website."),
         ]),
    dict(key="wp-plugin", name="WordPress Plugin Promo", category="wordpress_plugin",
         description="Plugin launch promo: hook, pain points, feature highlights, ratings and download CTA.",
         build=lambda p, look: [
             hook(p, look, 5, "NEW WORDPRESS PLUGIN", "Build faster forms.\nConvert more visitors.", "A lightweight form builder for WordPress. No code required.",
                  ["Form submitted", "New lead captured", "Email sent"],
                  "Introducing FormPilot, the lightweight form builder for WordPress."),
             problem(p, look, 4, "Slow, bloated\nform plugins?", ["Heavy page load", "Complex setup", "Spam submissions", "Expensive add-ons"],
                     "Most form plugins are heavy, complicated and expensive."),
             feature(p, look, 5, "DRAG & DROP", "Build in minutes,\nnot hours", "Pick a field, drop it in, publish. That is all it takes.",
                     ["Name field added", "Email field added", "Spam protection on"],
                     "Drag, drop and publish a beautiful form in minutes."),
             stat(p, look, 4, "4.9 ★", "rated by 20,000+ WordPress sites", "Loved by over twenty thousand WordPress sites."),
             cta(p, look, 4, "Get FormPilot free", "Download on WordPress.org  →", "Free forever  ·  Pro from $49",
                 "Download FormPilot free from WordPress dot org."),
         ]),
]


def build_premium_templates() -> list[dict]:
    out = []
    for bp in BLUEPRINTS:
        for look, label in (("light", "Aurora Light"), ("dark", "Cinematic Dark")):
            p = PALETTE[look]
            out.append({
                "id": f"tpl-{look}-{bp['key']}",
                "name": f"{label} · {bp['name']}",
                "category": bp["category"],
                "description": bp["description"],
                "thumbnail_color": p["thumb"],
                "aspect_ratio": "16:9",
                "scenes": bp["build"](p, look),
                "meta": {"look": look, "bgm_preset": p["bgm"], "sfx_look": p["sfx_look"], "premium": True},
            })
    return out

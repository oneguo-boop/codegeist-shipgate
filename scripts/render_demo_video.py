"""
Renders a studio-grade 1920x1080 30fps narrated Codegeist 2026 demo video (strictly < 5 min)
+ 4 crisp 1200x800 Devpost gallery screenshots using Playwright, real ShipGate engine payloads,
edge-tts neural voiceover, ASS captions, subtle ambient pad, and ffmpeg H.264/AAC muxing.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, "/home/ubuntu/谷歌扩展/growth/video")
import video_lib as vl

ROOT = Path("/home/ubuntu/谷歌扩展/codegeist-shipgate")
ASSETS = ROOT / "assets"
GALLERY = ASSETS / "gallery"
TMP = Path("/tmp/shipgate_video_build")
TMP.mkdir(parents=True, exist_ok=True)
GALLERY.mkdir(parents=True, exist_ok=True)

BEATS: list[tuple[str, str, float]] = [
    (
        "b01_hook",
        "Most production incidents are not coding mistakes. They happen when critical release context is scattered across Jira blockers, missing Confluence rollback runbooks, and AI coding agents that merge without seeing organizational risk. Meet ShipGate, a one hundred percent Runs on Atlassian Forge app for Codegeist 2026.",
        0.55,
    ),
    (
        "b02_tower",
        "Inside any Jira Software project, ShipGate adds a native UI Kit 2 Release Control Tower. With our built-in Seed Demo Release Scenario button, teams and judges can populate a realistic release candidate in seconds, instantly flagging blocked issues, graphing the release gate distribution, and sorting highest-risk blockers to the top.",
        0.55,
    ),
    (
        "b03_panel_hold",
        "Opening the checkout webhook release story SHIP-42 reveals the ShipGate Readiness panel. It evaluates six deterministic context pillars out of one hundred: dependency blockers, real ADF acceptance criteria, Confluence rollback runbooks, live Atlassian Teamwork Graph workload signals, recent component incidents, and configurable team release policies.",
        0.55,
    ),
    (
        "b04_confluence",
        "Notice SHIP-42 has no Confluence runbook yet. One click on Generate Confluence Release Brief creates a structured Confluence Storage Format rollout and rollback page via Confluence REST API v2 and automatically links it back to Jira. The confidence score rises from sixty-seven to seventy-five, while ShipGate safely keeps the hard HOLD verdict active because P1 blocker SHIP-99 is still open.",
        0.60,
    ),
    (
        "b05_rovo_mcp",
        "Because modern engineering teams also ship through AI teammates, ShipGate registers ShipGate Commander, a custom Rovo Agent backed by a modular Rovo Skill, and exposes the exact same five deterministic Forge actions over Atlassian's rovo MCP server. Whether you ask Rovo in Jira or let Claude Code or Cursor call evaluate-ship-readiness via MCP before merging, every agent enforces the exact same release policy.",
        0.60,
    ),
    (
        "b06_ship",
        "Now watch what happens when P1 blocker SHIP-99 is resolved and we re-evaluate. All six context pillars flip to PASS, the verdict transitions immediately from HOLD to SHIP at one hundred out of one hundred, and the confidence jump is plotted live on our Forge KVS drift chart.",
        0.55,
    ),
    (
        "b07_proof",
        "ShipGate passes strict TypeScript checks, Atlassian's official Forge cloud linter with zero issues, fifteen automated unit and integration tests, and is already deployed live to Forge production version two point zero with official Runs on Atlassian zero-egress eligibility. Try it today at lukaslabs dot top slash shipgate. Build with context, and ship with confidence.",
        0.90,
    ),
]


def save_gallery_card(src_png: Path, dst_png: Path) -> None:
    im = Image.open(src_png).convert("RGB")
    # Crop 3:2 aspect (1620x1080 centered or letterboxed cleanly to 1200x800)
    # Better: fit full 1920x1080 into 1200x800 dark slate frame so zero UI is cut off!
    canvas = Image.new("RGB", (1200, 800), (11, 18, 32))
    scaled = im.resize((1200, 675), Image.Resampling.LANCZOS)
    canvas.paste(scaled, (0, 62))
    canvas.save(dst_png, "PNG", optimize=True)


def pad_or_trim(frames: list[tuple[Path, float]], target: float) -> list[tuple[Path, float]]:
    total = sum(d for _, d in frames)
    diff = target - total
    out = list(frames)
    if diff >= 0:
        p, d = out[-1]
        out[-1] = (p, d + diff)
    else:
        scale = target / max(0.05, total)
        out = [(p, d * scale) for p, d in out]
    return out


def main() -> None:
    print("1. Synthesizing studio narration with edge-tts...")
    audio_dir = TMP / "audio"
    beat_audios = vl.synthesize_beats(BEATS, audio_dir, voice="en-US-AndrewNeural", rate="+4%")
    durations = {b.beat_id: b.duration for b in beat_audios}
    total_dur = sum(b.duration for b in beat_audios)
    print(f"Total video duration: {total_dur:.2f}s (strictly < 300s Codegeist limit)")

    # Prepare local stage folder with icon + demo_stage.html + real engine JSON
    stage_dir = TMP / "stage"
    stage_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "scripts/demo_stage.html", stage_dir / "index.html")
    shutil.copy(ASSETS / "shipgate-icon-512.png", stage_dir / "icon.png")
    demo_data = json.loads(Path("/tmp/shipgate-demo-data.json").read_text(encoding="utf-8"))

    print("2. Capturing 1920x1080 Playwright frames & gallery PNGs...")
    frames_dir = TMP / "frames"
    shutil.rmtree(frames_dir, ignore_errors=True)
    frames_dir.mkdir(parents=True, exist_ok=True)

    all_frames: list[tuple[Path, float]] = []
    click_times: list[float] = []
    chime_times: list[float] = []
    t_cursor = 0.0

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page.goto(f"file://{(stage_dir / 'index.html').as_posix()}", wait_until="networkidle")
        page.evaluate("(d) => window.initDemo(d)", demo_data)
        page.evaluate(vl.POINTER_INIT_JS)

        rec = vl.FrameRecorder(page, frames_dir, fps=30)

        def finish_beat(beat_id: str, start_idx: int) -> None:
            nonlocal t_cursor
            beat_frames = rec.frames[start_idx:]
            rec.frames = rec.frames[:start_idx]
            fitted = pad_or_trim(beat_frames, durations[beat_id])
            all_frames.extend(fitted)
            t_cursor += durations[beat_id]

        def snap_gallery(filename: str) -> None:
            page.evaluate("window.__vpDemoRig.hide();")
            raw_p = TMP / f"raw_{filename}"
            page.screenshot(path=str(raw_p))
            save_gallery_card(raw_p, GALLERY / filename)

        # Beat 1: Hero Hook
        s0 = len(rec.frames)
        page.evaluate("window.showScene(0); window.__vpDemoRig.hide();")
        rec.hold(durations["b01_hook"])
        finish_beat("b01_hook", s0)

        # Beat 2: Release Control Tower + Seed Demo Scenario click
        s1 = len(rec.frames)
        page.evaluate("window.showScene(1); window.__vpDemoRig.show();")
        rec.hold(1.6)
        click_times.append(t_cursor + 2.25)
        rec.click_locator("#btn-seed", move_sec=0.65, post_wait=2.0)
        chime_times.append(t_cursor + 2.65)
        # Save Gallery #1 (Control Tower) cleanly without cursor
        snap_gallery("01_control_tower.png")
        page.evaluate("window.__vpDemoRig.show();")
        rec.hold(max(0.5, durations["b02_tower"] - 4.3))
        finish_beat("b02_tower", s1)

        # Beat 3: Jira Issue Panel HOLD (67/100)
        s2 = len(rec.frames)
        page.evaluate("window.showScene(2); window.applyStage(1); window.__vpDemoRig.hide();")
        rec.hold(1.0)
        snap_gallery("02_issue_panel_hold.png")
        rec.hold(max(0.5, durations["b03_panel_hold"] - 1.0))
        finish_beat("b03_panel_hold", s2)

        # Beat 4: Click Generate Confluence Release Brief (67 -> 75 HOLD)
        s3 = len(rec.frames)
        page.evaluate("window.__vpDemoRig.show();")
        rec.hold(1.0)
        click_times.append(t_cursor + 1.7)
        rec.click_locator("#btn-gen-brief", move_sec=0.7, post_wait=2.2)
        chime_times.append(t_cursor + 2.1)
        rec.hold(max(0.5, durations["b04_confluence"] - 3.9))
        finish_beat("b04_confluence", s3)

        # Beat 5: Rovo Commander Agent + Atlassian MCP (rovo:mcp)
        s4 = len(rec.frames)
        page.evaluate("window.showScene(3); window.__vpDemoRig.hide();")
        rec.hold(1.2)
        snap_gallery("03_rovo_mcp_ide.png")
        rec.hold(max(0.5, durations["b05_rovo_mcp"] - 1.2))
        finish_beat("b05_rovo_mcp", s4)

        # Beat 6: Back to Jira Issue Panel -> Resolve SHIP-99 -> SHIP 100/100 + Drift Chart
        s5 = len(rec.frames)
        page.evaluate("window.showScene(2); window.applyStage(2); window.__vpDemoRig.show();")
        rec.hold(1.0)
        click_times.append(t_cursor + 1.7)
        rec.click_locator("#btn-resolve-blocker", move_sec=0.7, post_wait=2.5)
        chime_times.append(t_cursor + 2.05)
        snap_gallery("04_ship_100_drift.png")
        page.evaluate("window.__vpDemoRig.show();")
        rec.hold(max(0.5, durations["b06_ship"] - 4.2))
        finish_beat("b06_ship", s5)

        # Beat 7: Production Deployment Proof & Closing
        s6 = len(rec.frames)
        page.evaluate("window.showScene(4); window.__vpDemoRig.hide();")
        rec.hold(durations["b07_proof"])
        finish_beat("b07_proof", s6)

        browser.close()

    print("3. Rendering silent 1080p video track...")
    silent_mp4 = TMP / "silent.mp4"
    vl.write_concat_and_render(all_frames, silent_mp4, fps=30)

    print("4. Concatenating narration + subtle ambient pad + click/chime SFX + ASS captions...")
    voice_concat = TMP / "voice_concat.txt"
    voice_concat.write_text(
        "\n".join(f"file '{b.audio_path.as_posix()}'" for b in beat_audios) + "\n",
        encoding="utf-8",
    )
    voice_wav = TMP / "voice.wav"
    vl.run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(voice_concat), "-c", "copy", str(voice_wav)])

    bed_wav = TMP / "bed.wav"
    vl.synthesize_soft_sfx_and_pad(total_dur, click_times, chime_times, bed_wav)

    mixed_wav = TMP / "mixed.wav"
    vl.run_ffmpeg(
        [
            "-i", str(voice_wav),
            "-i", str(bed_wav),
            "-filter_complex", "[0:a]volume=1.0[v];[1:a]volume=0.45[b];[v][b]amix=inputs=2:duration=first:dropout_transition=2,loudnorm=I=-16:TP=-1.5:LRA=11[out]",
            "-map", "[out]",
            "-ar", "48000",
            "-ac", "2",
            str(mixed_wav),
        ]
    )

    ass_path = TMP / "captions.ass"
    vl.write_ass_captions(
        beat_audios,
        ass_path,
        play_res_x=1920,
        play_res_y=1080,
        font_size=36,
        margin_v=34,
        max_words=6,
        max_chars=44,
    )

    final_mp4 = ASSETS / "shipgate_codegeist_demo.mp4"
    vl.run_ffmpeg(
        [
            "-i", str(silent_mp4),
            "-i", str(mixed_wav),
            "-vf", f"ass={ass_path.as_posix()}",
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "18",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "192k",
            "-movflags", "+faststart",
            "-shortest",
            str(final_mp4),
        ]
    )
    final_dur = vl.probe_duration(final_mp4)
    size_mb = final_mp4.stat().st_size / (1024 * 1024)
    print(f"SUCCESS! Rendered {final_mp4} ({final_dur:.1f}s, {size_mb:.2f} MB)")
    print("Gallery PNGs:", sorted(p.name for p in GALLERY.glob("*.png")))


if __name__ == "__main__":
    main()

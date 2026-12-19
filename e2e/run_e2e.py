"""End-to-end tests for the real FlowOra desktop application.

The tests attach to the app's WebView2 window over the Chrome DevTools
Protocol and drive it with real mouse and keyboard input, then check the
results on screen and on disk.

Usage
-----
    # against a build (starts and stops the app itself):
    python e2e/run_e2e.py --exe src-tauri/target/release/flowora.exe

    # against an app that is already running with FLOWORA_E2E_PORT=9223
    # (for example `npm run app:dev` with that variable set):
    python e2e/run_e2e.py

Requires: pip install playwright
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

PORT = int(os.environ.get("FLOWORA_E2E_PORT", "9223"))
ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "e2e" / ".tmp" / "screenshots"


class Check:
    """Collects pass/fail results so one failure does not hide the rest."""

    def __init__(self) -> None:
        self.passed: list[str] = []
        self.failed: list[str] = []

    def ok(self, condition: bool, label: str, detail: object = "") -> bool:
        if condition:
            self.passed.append(label)
            print(f"  ok    {label}")
        else:
            self.failed.append(label)
            print(f"  FAIL  {label}  {detail}")
        return bool(condition)


def cdp_ready() -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=1) as r:
            return b"Browser" in r.read()
    except Exception:
        return False


def wait_for_cdp(seconds: float) -> bool:
    deadline = time.time() + seconds
    while time.time() < deadline:
        if cdp_ready():
            return True
        time.sleep(0.4)
    return False


class App:
    def __init__(self, page: Page, work: Path, exe: Path | None) -> None:
        self.page = page
        self.work = work
        self.exe = exe

    # ── helpers ──────────────────────────────────────────────────────────
    def js(self, expression: str, arg=None):
        return self.page.evaluate(expression, arg)

    def reset(self, settings: dict | None = None) -> None:
        """Back to a fresh workspace with known settings."""
        self.js(
            "s => { localStorage.clear(); localStorage.setItem('flowora.settings', JSON.stringify(s)); }",
            settings or {"theme": "dark", "libraryOpen": False},
        )
        # Drafts would bring the previous test's documents back; start each test from nothing.
        self.js("() => window.__floworaE2E.resetSession()")
        self.page.reload()
        self.page.wait_for_selector('[data-testid="welcome"]')

    def crash_and_restart(self) -> None:
        """Reloads the window without any chance to save, as a crash or power cut would."""
        self.page.reload()
        self.page.wait_for_selector(".tab, [data-testid='welcome']")
        self.page.wait_for_timeout(350)

    def flush_drafts(self) -> None:
        self.js("() => window.__floworaE2E.flushDrafts()")

    def shot(self, name: str) -> None:
        SHOTS.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(SHOTS / f"{name}.png"))

    def queue_save(self, path: Path | None) -> None:
        self.js("p => window.__floworaE2E.dialogs.save(p)", str(path) if path else None)

    def queue_open(self, paths: list[Path]) -> None:
        self.js("p => window.__floworaE2E.dialogs.open(p)", [str(p) for p in paths])

    def tabs(self) -> list[str]:
        return self.js("() => [...document.querySelectorAll('.tab .tab-name')].map(e => e.textContent)")

    def active_tab(self) -> str | None:
        return self.js("() => document.querySelector('.tab.is-active .tab-name')?.textContent ?? null")

    def is_dirty(self, name: str) -> bool:
        return self.js(
            "n => [...document.querySelectorAll('.tab')].some(t => t.querySelector('.tab-name')?.textContent === n && t.dataset.dirty === 'true')",
            name,
        )

    def click_tab(self, name: str) -> None:
        self.page.locator(".tab", has_text=name).first.click()
        self.page.wait_for_timeout(120)

    def status(self, key: str) -> str:
        el = self.page.locator(f'[data-testid="status-{key}"]')
        return el.inner_text().strip() if el.count() else ""

    def toasts(self) -> list[str]:
        return self.js("() => [...document.querySelectorAll('.fo-toast')].map(t => t.textContent)")

    def wait_toast(self, text: str, timeout: int = 6000) -> bool:
        try:
            self.page.locator(".fo-toast", has_text=text).first.wait_for(timeout=timeout)
            return True
        except Exception:
            return False

    def new_file(self, language: str) -> None:
        self.page.click('[data-testid="new-file"]')
        self.page.click(f'[data-testid="new-file-menu"] [data-new="{language}"]')
        self.page.wait_for_timeout(250)

    def type_in_editor(self, text: str) -> None:
        self.page.click(".text-pane .cm-content")
        self.page.keyboard.insert_text(text)
        self.page.wait_for_timeout(150)

    def editor_text(self) -> str:
        return self.js("() => [...document.querySelectorAll('.text-pane .cm-content .cm-line')].map(l => l.textContent).join('\\n')")

    # ── board helpers ────────────────────────────────────────────────────
    def canvas(self) -> dict:
        return self.page.locator('[data-testid="board-canvas"]').bounding_box()

    def drag(self, x1, y1, x2, y2, steps: int = 8, **modifiers) -> None:
        c = self.canvas()
        self.page.mouse.move(c["x"] + x1, c["y"] + y1)
        self.page.mouse.down()
        self.page.mouse.move(c["x"] + x2, c["y"] + y2, steps=steps)
        self.page.mouse.up()
        self.page.wait_for_timeout(80)

    def click_canvas(self, x, y, **kw) -> None:
        c = self.canvas()
        self.page.mouse.click(c["x"] + x, c["y"] + y, **kw)
        self.page.wait_for_timeout(80)

    def tool(self, name: str) -> None:
        self.page.click(f'[data-tool-button="{name}"]')

    def objects(self) -> int:
        text = self.status("count")
        return int(text.split()[0]) if text else -1

    def selected(self) -> int:
        text = self.status("count")
        return int(text.split("(")[1].split()[0]) if "(" in text else 0

    def element_boxes(self) -> list[dict]:
        """Screen boxes of every element on the board, in drawing order."""
        return self.js(
            """() => { const host = document.querySelector('[data-testid="board-canvas"]').getBoundingClientRect();
              return [...document.querySelectorAll('.board-svg g[data-id]')].map(g => { const r = g.getBoundingClientRect();
                return { id: g.dataset.id, x: Math.round(r.x - host.x), y: Math.round(r.y - host.y), w: Math.round(r.width), h: Math.round(r.height), text: g.textContent }; }); }"""
        )


# ── scenarios ───────────────────────────────────────────────────────────────


def test_code_files(app: App, t: Check) -> None:
    print("\nCode files: language detection, highlighting, save, reopen")
    app.reset()
    app.new_file("tsx")
    t.ok(app.active_tab() == "Untitled-1.tsx", "new TSX file gets the .tsx extension", app.tabs())
    t.ok(app.status("language") == "TypeScript React", "language label is TypeScript React", app.status("language"))
    t.ok(app.status("format") == "TSX", "status bar shows the TSX format", app.status("format"))
    icon = app.js("() => document.querySelector('.tab.is-active img')?.src ?? ''")
    t.ok("react" in icon.lower() or icon.startswith("data:image/svg"), "tab shows a language icon", icon[:60])

    code = "import { useState } from 'react';\n\nexport function Counter() {\n  const [n, setN] = useState<number>(0);\n  return <button onClick={() => setN(n + 1)}>{n}</button>;\n}\n"
    app.type_in_editor(code)
    app.page.wait_for_timeout(700)  # grammar loads on demand
    colours = app.js("() => new Set([...document.querySelectorAll('.text-pane .cm-line span')].map(s => getComputedStyle(s).color)).size")
    t.ok(colours >= 4, "syntax highlighting uses several colours", colours)
    t.ok(app.is_dirty("Untitled-1.tsx"), "unsaved edits mark the tab")
    t.ok("Ln 7" in app.status("cursor"), "cursor position is reported", app.status("cursor"))

    target = app.work / "Counter.tsx"
    app.queue_save(target)
    app.page.keyboard.press("Control+s")
    app.page.wait_for_timeout(500)
    t.ok(target.exists(), "Save As writes the file")
    t.ok(target.exists() and target.read_bytes() == code.replace("\n", "\r\n").encode(), "saved bytes match what was typed (CRLF)")
    t.ok(app.active_tab() == "Counter.tsx" and not app.is_dirty("Counter.tsx"), "tab takes the file name and is clean", app.tabs())

    app.type_in_editor("// edited\n")
    t.ok(app.is_dirty("Counter.tsx"), "editing again marks it unsaved")
    app.page.keyboard.press("Control+z")
    app.page.wait_for_timeout(150)
    t.ok(not app.is_dirty("Counter.tsx"), "undo back to the saved text clears the mark")
    app.page.keyboard.press("Control+y")
    app.page.wait_for_timeout(150)
    t.ok(app.is_dirty("Counter.tsx"), "redo brings the edit back")
    app.page.keyboard.press("Control+s")
    app.page.wait_for_timeout(400)
    t.ok(b"// edited" in target.read_bytes() and not app.is_dirty("Counter.tsx"), "Ctrl+S saves in place")
    leftovers = [p.name for p in app.work.iterdir() if "flowora-tmp" in p.name]
    t.ok(not leftovers, "no temporary files are left behind", leftovers)


def test_open_files(app: App, t: Check) -> None:
    print("\nOpening files: formats, encodings, line endings")
    app.reset()
    samples = {
        "script.py": ("#!/usr/bin/env python3\ndef main():\n    print('hi')\n", "utf-8", "Python", "PY"),
        "data.json": ('{\n  "name": "flowora",\n  "ok": true\n}\n', "utf-8", "JSON", "JSON"),
        "notes.txt": ("plain text\r\nwith windows endings\r\n", "utf-8", "Plain text", "TXT"),
        "Main.java": ("public class Main {\n  public static void main(String[] a) {}\n}\n", "utf-8", "Java", "JAVA"),
        "legacy.txt": ("caf\u00e9 na\u00efve\n", "utf-16", "Plain text", "TXT"),
        "Dockerfile": ("FROM node:20\nRUN npm ci\n", "utf-8", "Dockerfile", "Dockerfile"),
    }
    paths = []
    for name, (text, encoding, _lang, _fmt) in samples.items():
        path = app.work / name
        path.write_bytes(text.encode(encoding))
        paths.append(path)
    app.queue_open(paths)
    app.page.click('[data-testid="open-file"]')
    app.page.wait_for_timeout(900)
    t.ok(app.tabs() == list(samples), "all six files open as tabs", app.tabs())

    for name, (text, encoding, language, fmt) in samples.items():
        app.click_tab(name)
        t.ok(app.status("language") == language, f"{name}: detected as {language}", app.status("language"))
        t.ok(app.status("format") == fmt, f"{name}: format {fmt}", app.status("format"))
    app.click_tab("notes.txt")
    t.ok(app.status("eol") == "CRLF", "notes.txt keeps CRLF line endings", app.status("eol"))
    app.click_tab("script.py")
    t.ok(app.status("eol") == "LF", "script.py keeps LF line endings", app.status("eol"))
    app.click_tab("legacy.txt")
    t.ok(app.status("encoding") == "UTF-16 LE", "legacy.txt is read as UTF-16", app.status("encoding"))
    t.ok("café naïve" in app.editor_text(), "UTF-16 text is decoded correctly", app.editor_text())

    # Edit and save the UTF-16 file: encoding and BOM must survive.
    app.type_in_editor("x")
    app.page.keyboard.press("Control+s")
    app.page.wait_for_timeout(400)
    raw = (app.work / "legacy.txt").read_bytes()
    t.ok(raw[:2] == b"\xff\xfe" and "café" in raw.decode("utf-16"), "saving keeps the UTF-16 encoding and BOM", raw[:8])

    # Saving the CRLF file must not change its line endings.
    app.click_tab("notes.txt")
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+End")
    app.page.keyboard.insert_text("more")
    app.page.keyboard.press("Control+s")
    app.page.wait_for_timeout(400)
    t.ok((app.work / "notes.txt").read_bytes() == b"plain text\r\nwith windows endings\r\nmore", "CRLF file is saved with CRLF", (app.work / "notes.txt").read_bytes())

    # Manual language override.
    app.click_tab("notes.txt")
    app.page.click('[data-testid="status-language"]')
    app.page.fill('[data-testid="language-picker"] input', "rust")
    app.page.keyboard.press("Enter")
    app.page.wait_for_timeout(300)
    t.ok(app.status("language") == "Rust", "language can be overridden by hand", app.status("language"))

    # Opening the same file twice focuses the existing tab.
    app.queue_open([app.work / "data.json"])
    app.page.keyboard.press("Control+o")
    app.page.wait_for_timeout(400)
    t.ok(app.tabs().count("data.json") == 1 and app.active_tab() == "data.json", "re-opening a file focuses its tab", app.tabs())

    # A binary file is refused with an explanation, and nothing else breaks.
    binary = app.work / "image.bin"
    binary.write_bytes(bytes(range(256)) * 4)
    app.queue_open([binary])
    app.page.keyboard.press("Control+o")
    t.ok(app.wait_toast("binary"), "binary files are refused with a clear message", app.toasts())
    t.ok("image.bin" not in app.tabs(), "the binary file is not opened")
    app.queue_open([app.work / "does-not-exist.txt"])
    app.page.keyboard.press("Control+o")
    t.ok(app.wait_toast("Could not open does-not-exist.txt"), "a missing file reports an error", app.toasts())


def test_editing_tools(app: App, t: Check) -> None:
    print("\nEditor tools: find and replace, wrap, Markdown")
    app.reset()
    app.new_file("javascript")
    app.type_in_editor("const alpha = 1;\nconst beta = alpha + alpha;\nfunction run() {\n  return alpha;\n}\n")
    app.page.keyboard.press("Control+f")
    app.page.wait_for_selector('[data-testid="search-panel"]')
    app.page.keyboard.insert_text("alpha")
    app.page.wait_for_timeout(250)
    count = app.page.locator(".search-count").inner_text()
    t.ok("4" in count, "find counts every match", count)
    app.page.keyboard.press("Enter")
    app.page.wait_for_timeout(120)
    t.ok("of 4" in app.page.locator(".search-count").inner_text(), "Enter steps to the next match", app.page.locator(".search-count").inner_text())
    app.page.keyboard.press("Control+h")
    app.page.wait_for_selector('input[aria-label="Replace with"]')
    app.page.fill('input[aria-label="Replace with"]', "omega")
    app.page.locator(".search-btn", has_text="Replace all").click()
    app.page.wait_for_timeout(200)
    text = app.editor_text()
    t.ok("alpha" not in text and text.count("omega") == 4, "replace all rewrites every match", text)
    app.page.keyboard.press("Escape")

    # Auto-pairing and indentation.
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+End")
    app.page.keyboard.type("if (x) {")
    app.page.keyboard.press("Enter")
    app.page.keyboard.type("go(")
    text = app.editor_text()
    t.ok("if (x) {\n  go()\n}" in text, "brackets are paired and the body is indented", text[-40:])

    # Line numbers and folding are present for code.
    t.ok(app.page.locator(".cm-lineNumbers").count() == 1 and app.page.locator(".cm-foldGutter").count() == 1, "code has line numbers and a fold gutter")
    app.page.click('[data-testid="status-wrap"]')
    app.page.wait_for_timeout(150)
    t.ok(app.page.locator(".cm-lineWrapping").count() == 1, "word wrap can be switched on")
    app.page.click('[data-testid="status-wrap"]')

    # Markdown note with formatting tools and a live preview.
    app.page.keyboard.press("Control+n")
    app.page.wait_for_timeout(250)
    t.ok(app.status("language") == "Markdown", "Ctrl+N starts a Markdown note", app.status("language"))
    app.type_in_editor("Title\n\nsome words")
    layout = app.js(
        """() => { const e = document.querySelector('.text-pane .cm-editor').getBoundingClientRect();
          const c = document.querySelector('.text-pane .cm-content').getBoundingClientRect();
          return { numbers: document.querySelectorAll('.text-pane .cm-lineNumbers').length, left: c.left - e.left, share: c.width / e.width }; }"""
    )
    t.ok(layout["numbers"] == 1, "notes show line numbers", layout)
    t.ok(layout["left"] < 90 and layout["share"] > 0.9, "notes use the full width, starting at the left", layout)
    app.page.click('[data-testid="find"]')
    app.page.wait_for_selector('[data-testid="search-panel"] input[aria-label="Replace with"]')
    panel = app.page.locator('[data-testid="search-panel"]').bounding_box()
    first_line = app.page.locator(".text-pane .cm-line").first.bounding_box()
    t.ok(panel["y"] + panel["height"] <= first_line["y"] + 1, "the find and replace bar opens above the text, not over it", (panel, first_line))
    app.page.keyboard.insert_text("words")
    app.page.fill('input[aria-label="Replace with"]', "ideas")
    app.page.locator(".search-btn", has_text="Replace all").click()
    app.page.wait_for_timeout(150)
    t.ok("some ideas" in app.editor_text(), "find and replace works in notes", app.editor_text())
    app.page.keyboard.press("Control+z")
    app.page.keyboard.press("Escape")
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+a")
    app.page.keyboard.press("Control+b")
    app.page.wait_for_timeout(100)
    t.ok(app.editor_text().startswith("**Title"), "Ctrl+B makes the selection bold", app.editor_text()[:20])
    app.page.keyboard.press("Control+z")
    app.page.keyboard.press("Control+Home")
    app.page.click('button[aria-label="Heading 1"]')
    t.ok(app.editor_text().startswith("# Title"), "the heading button formats the line", app.editor_text()[:20])
    app.page.click('[aria-label="Markdown view"] button:nth-child(2)')
    app.page.wait_for_selector('[data-testid="markdown-preview"] h1')
    t.ok(app.page.locator('[data-testid="markdown-preview"] h1').inner_text() == "Title", "the preview renders the heading")
    app.type_in_editor("\n\n<script>window.__pwned = 1</script><img src=x onerror=\"window.__pwned = 2\">")
    app.page.wait_for_timeout(500)
    t.ok(app.js("() => window.__pwned === undefined"), "scripts in a note never run in the preview")
    app.shot("editor-markdown-split")


def test_board(app: App, t: Check) -> None:
    print("\nBoard: drawing, selection, connectors, undo")
    app.reset()
    app.page.click('[data-testid="start-board"]')
    app.page.wait_for_selector('[data-testid="board-canvas"]')
    app.page.wait_for_timeout(300)

    app.page.keyboard.press("r")
    app.drag(200, 200, 380, 300)
    t.ok(app.objects() == 1 and app.selected() == 1, "dragging with the rectangle tool creates a shape", app.status("count"))
    app.tool("ellipse")
    app.click_canvas(700, 250)
    t.ok(app.objects() == 2, "clicking with a shape tool drops a default-sized shape", app.status("count"))

    app.page.mouse.dblclick(app.canvas()["x"] + 290, app.canvas()["y"] + 250)
    app.page.wait_for_timeout(150)
    app.page.keyboard.insert_text("Parse request")
    app.page.keyboard.press("Escape")
    app.page.wait_for_timeout(120)
    t.ok(any("Parse request" in b["text"] for b in app.element_boxes()), "double-click edits a shape's label")

    app.page.keyboard.press("c")
    app.drag(290, 250, 700, 250)
    t.ok(app.objects() == 3, "the connector tool draws a connector", app.status("count"))
    line_before = app.js("() => document.querySelector('.board-svg g[data-id]:last-of-type path').getAttribute('d')")

    app.click_canvas(480, 640)
    t.ok(app.selected() == 0, "clicking empty canvas clears the selection")
    app.drag(700, 250, 780, 470)
    boxes = app.element_boxes()
    ellipse = boxes[1]
    line_after = app.js("() => document.querySelector('.board-svg g[data-id]:last-of-type path').getAttribute('d')")
    t.ok(abs(ellipse["x"] + ellipse["w"] / 2 - 780) < 6 and abs(ellipse["y"] + ellipse["h"] / 2 - 470) < 6, "dragging moves the shape", ellipse)
    t.ok(line_before != line_after, "the connector re-routes when its shape moves")
    line = boxes[2]
    reaches = abs((line["x"] + line["w"]) - ellipse["x"]) < 14 or abs((line["y"] + line["h"]) - ellipse["y"]) < 14
    t.ok(reaches, "the connector still ends at the moved shape", (line, ellipse))

    app.page.keyboard.press("Control+z")
    app.page.wait_for_timeout(120)
    back = app.element_boxes()[1]
    t.ok(abs(back["x"] + back["w"] / 2 - 700) < 6, "undo puts the shape back", back)
    app.page.keyboard.press("Control+y")
    app.page.wait_for_timeout(120)
    again = app.element_boxes()[1]
    t.ok(abs(again["x"] + again["w"] / 2 - 780) < 6, "redo moves it again", again)

    # Resize from the south-east handle.
    app.click_canvas(290, 250)
    before = app.element_boxes()[0]
    handle = app.page.locator('.board-overlay [data-handle="se"]').bounding_box()
    c = app.canvas()
    app.drag(handle["x"] - c["x"] + 4, handle["y"] - c["y"] + 4, handle["x"] - c["x"] + 64, handle["y"] - c["y"] + 44)
    after = app.element_boxes()[0]
    t.ok(after["w"] - before["w"] > 50 and after["h"] - before["h"] > 30, "dragging a corner handle resizes", (before, after))

    # Rotate with the rotate handle.
    rot = app.page.locator('.board-overlay [data-handle="rotate"]').bounding_box()
    app.drag(rot["x"] - c["x"] + 5, rot["y"] - c["y"] + 5, rot["x"] - c["x"] + 120, rot["y"] - c["y"] + 60)
    transform = app.js("() => document.querySelector('.board-svg g[data-id]').getAttribute('transform')")
    t.ok("rotate(" in transform, "the rotate handle rotates the shape", transform)
    app.page.keyboard.press("Control+z")

    # Marquee select, group, duplicate, delete.
    app.drag(120, 120, 1000, 640)
    t.ok(app.selected() == 3, "a marquee selects everything it touches", app.status("count"))
    app.page.keyboard.press("Control+g")
    app.click_canvas(480, 700)
    app.click_canvas(250, 230)
    t.ok(app.selected() == 3, "clicking one member selects the whole group", app.status("count"))
    app.page.keyboard.press("Control+d")
    app.page.wait_for_timeout(120)
    t.ok(app.objects() == 6 and app.selected() == 3, "duplicate copies the selection", app.status("count"))
    app.page.keyboard.press("Delete")
    t.ok(app.objects() == 3, "delete removes the selection", app.status("count"))
    app.page.keyboard.press("Control+z")
    t.ok(app.objects() == 6, "undo restores deleted objects", app.status("count"))
    app.page.keyboard.press("Control+z")
    t.ok(app.objects() == 3, "undo removes the duplicates", app.status("count"))

    # Copy and paste.
    app.page.keyboard.press("Control+a")
    app.page.keyboard.press("Control+c")
    app.page.mouse.move(c["x"] + 500, c["y"] + 560)
    app.page.keyboard.press("Control+v")
    app.page.wait_for_timeout(120)
    t.ok(app.objects() == 6, "copy and paste adds the copied objects", app.status("count"))
    app.page.keyboard.press("Control+z")

    # Freehand, text, sticky note, eraser.
    app.page.keyboard.press("Escape")
    app.page.keyboard.press("p")
    app.drag(150, 560, 420, 600, steps=20)
    t.ok(app.objects() == 4, "the pen draws a freehand stroke", app.status("count"))
    app.page.keyboard.press("t")
    app.click_canvas(520, 120)
    app.page.keyboard.insert_text("A label")
    app.page.keyboard.press("Escape")
    app.page.wait_for_timeout(120)
    t.ok(app.objects() == 5 and any(b["text"] == "A label" for b in app.element_boxes()), "the text tool adds text", app.status("count"))
    app.page.keyboard.press("s")
    app.click_canvas(600, 300)
    app.page.keyboard.insert_text("Remember")
    app.page.keyboard.press("Escape")
    app.page.wait_for_timeout(120)
    t.ok(app.objects() == 6, "the sticky-note tool adds a note", app.status("count"))
    app.page.keyboard.press("e")
    app.drag(140, 580, 430, 580, steps=20)
    t.ok(app.objects() == 5, "the eraser removes what it crosses", app.status("count"))
    app.page.keyboard.press("v")

    # Styling through the panel.
    app.click_canvas(480, 640)
    app.click_canvas(600, 300)
    t.ok(app.page.locator('[data-testid="style-panel"]').count() == 1, "the style panel appears for a selection")
    app.page.locator('[data-testid="style-panel"] .sp-section', has_text="Fill").locator(".swatch").nth(2).click()
    fill = app.js("() => [...document.querySelectorAll('.board-svg g[data-id]')].pop().querySelector('path').getAttribute('fill')")
    t.ok(fill == "#bfe6ff", "picking a fill swatch recolours the note", fill)

    # Context menu on an object.
    c = app.canvas()
    n = app.objects()
    app.page.mouse.click(c["x"] + 290, c["y"] + 250, button="right")
    app.page.wait_for_selector(".fo-menu")
    labels = app.js("() => [...document.querySelectorAll('.fo-menu-label')].map(e => e.textContent)")
    t.ok({"Cut", "Copy", "Duplicate", "Bring to front", "Delete"} <= set(labels), "right-click opens a context menu for the object", labels)
    app.page.locator(".fo-menu-item", has_text="Duplicate").click()
    t.ok(app.objects() > n, "the context menu's Duplicate works", app.status("count"))
    app.page.keyboard.press("Control+z")

    # Smart guides appear while dragging one shape level with another.
    app.click_canvas(290, 250)
    app.page.keyboard.press("Control+Shift+g")
    app.click_canvas(480, 640)
    app.click_canvas(290, 250)
    t.ok(app.selected() == 1, "ungrouping makes the members selectable on their own again", app.status("count"))
    app.click_canvas(480, 640)
    boxes = app.element_boxes()
    ellipse = boxes[1]
    ex, ey = ellipse["x"] + ellipse["w"] / 2, ellipse["y"] + ellipse["h"] / 2
    app.page.mouse.move(c["x"] + ex, c["y"] + ey)
    app.page.mouse.down()
    app.page.mouse.move(c["x"] + ex + 40, c["y"] + boxes[0]["y"] + boxes[0]["h"] / 2 + 3, steps=6)
    app.page.wait_for_timeout(120)
    guides = app.page.locator(".sel-guide").count()
    app.page.mouse.up()
    t.ok(guides >= 1, "alignment guides show while dragging", guides)
    app.page.keyboard.press("Control+z")

    # Zoom and pan.
    app.page.keyboard.press("Control+=")
    t.ok(app.status("zoom") == "125%", "Ctrl+= zooms in", app.status("zoom"))
    app.page.keyboard.press("Control+0")
    t.ok(app.status("zoom") == "100%", "Ctrl+0 resets the zoom", app.status("zoom"))
    before = app.element_boxes()[0]
    app.page.mouse.move(c["x"] + 600, c["y"] + 400)
    app.page.mouse.wheel(0, 120)
    app.page.wait_for_timeout(120)
    after = app.element_boxes()[0]
    t.ok(after["y"] - before["y"] == -120, "the wheel pans the canvas", (before["y"], after["y"]))
    app.page.keyboard.press("Shift+Digit1")
    app.page.wait_for_timeout(150)
    app.shot("board-drawn")


def test_library_and_templates(app: App, t: Check) -> None:
    print("\nComponents and templates")
    app.reset({"theme": "dark", "libraryOpen": True})
    app.page.click('[data-testid="start-board"]')
    app.page.wait_for_selector('[data-testid="library"]')
    app.page.click('[data-component="flow-decision"]')
    t.ok(app.objects() == 1 and "Decision?" in app.element_boxes()[0]["text"], "clicking a component adds it to the board", app.status("count"))

    # Drag a component out of the library onto the canvas.
    app.page.locator('[aria-label="Component category"] button', has_text="Architecture").click()
    item = app.page.locator('[data-component="arch-database"]').bounding_box()
    c = app.canvas()
    app.page.mouse.move(item["x"] + 30, item["y"] + 25)
    app.page.mouse.down()
    app.page.mouse.move(c["x"] + 700, c["y"] + 500, steps=10)
    app.page.mouse.up()
    app.page.wait_for_timeout(150)
    dropped = app.element_boxes()[-1]
    t.ok(app.objects() == 2 and abs(dropped["x"] + dropped["w"] / 2 - 700) < 8, "dragging a component drops it under the pointer", dropped)

    # The dropped component is an ordinary, editable shape.
    app.page.keyboard.press("Enter")
    app.page.wait_for_timeout(120)
    app.page.keyboard.insert_text("Orders DB")
    app.page.keyboard.press("Escape")
    app.page.wait_for_timeout(120)
    t.ok("Orders DB" in app.element_boxes()[-1]["text"], "a component's label can be edited")

    app.page.fill('[data-testid="library"] input', "cache")
    t.ok(app.page.locator(".library-item").count() == 1, "components can be searched")
    app.page.fill('[data-testid="library"] input', "")

    counts = {}
    for template in ["flowchart", "architecture", "microservices", "database", "api-lifecycle", "sequence", "decision", "mindmap", "learning"]:
        app.page.keyboard.press("Control+Shift+n")
        app.page.wait_for_timeout(150)
        app.page.click('[data-testid="open-templates"]')
        app.page.click(f'[data-template="{template}"]')
        app.page.wait_for_timeout(450)
        counts[template] = app.objects()
    t.ok(all(n >= 7 for n in counts.values()), "every template inserts a real diagram", counts)
    app.shot("board-template")

    # Template elements stay editable: move one and its connectors follow.
    app.click_tab("Board 2")
    app.page.wait_for_timeout(250)
    first = app.element_boxes()[0]
    paths_before = app.js("() => [...document.querySelectorAll('.board-svg g[data-id] > path')].map(p => p.getAttribute('d')).join('|')")
    app.drag(first["x"] + first["w"] / 2, first["y"] + first["h"] / 2, first["x"] + first["w"] / 2 + 150, first["y"] + first["h"] / 2 + 10)
    moved = app.element_boxes()[0]
    paths_after = app.js("() => [...document.querySelectorAll('.board-svg g[data-id] > path')].map(p => p.getAttribute('d')).join('|')")
    t.ok(moved["x"] - first["x"] > 100, "a template shape can be moved", (first, moved))
    t.ok(paths_before != paths_after, "its connector follows")

    tabs_before = len(app.tabs())
    app.page.click('[data-testid="open-templates"]')
    app.page.click('[data-template="blank"]')
    app.page.wait_for_timeout(300)
    t.ok(len(app.tabs()) == tabs_before + 1 and app.objects() == 0, "Blank canvas opens an empty board", app.tabs())


def test_integration_and_project(app: App, t: Check) -> None:
    print("\nNotes + code + board together, and .prismnote projects")
    app.reset()
    source = app.work / "search.py"
    source.write_text("def find(items, target):\n    for i, item in enumerate(items):\n        if item == target:\n            return i\n    return -1\n", encoding="utf-8")
    app.queue_open([source])
    app.page.click('[data-testid="open-file"]')
    app.page.wait_for_timeout(500)

    # Send a selection to the board as a highlighted code card.
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+a")
    app.page.keyboard.press("Control+Shift+b")
    app.page.wait_for_selector('[data-testid="board-canvas"]')
    app.page.wait_for_timeout(900)
    t.ok(app.page.locator(".pane").count() == 2, "sending code to the board opens the split view")
    card = app.element_boxes()[0]
    t.ok("def find" in card["text"] and "search.py" in card["text"], "the code card carries the code and its file name", card["text"][:60])
    colours = app.js("() => new Set([...document.querySelectorAll('.board-svg tspan[fill]')].map(s => s.getAttribute('fill'))).size")
    t.ok(colours >= 3, "the code card is syntax highlighted", colours)
    app.shot("split-view")

    # A note beside it, plus a drawn shape on the board.
    app.page.keyboard.press("Control+n")
    app.type_in_editor("# Linear search\n\nWalk the list until the target shows up.")
    app.page.click('[data-testid="board-canvas"]', position={"x": 60, "y": 420})
    app.page.keyboard.press("u")
    app.drag(60, 430, 220, 500)
    count_before = app.objects()
    t.ok(count_before == 2, "the board has the card and a shape", app.status("count"))

    # Save everything as a project.
    project = app.work / "study.prismnote"
    app.queue_save(project)
    app.page.keyboard.press("Control+Alt+s")
    t.ok(app.wait_toast("Saved study.prismnote"), "the project saves", app.toasts())
    t.ok(project.exists(), "the .prismnote file exists")
    data = json.loads(project.read_text(encoding="utf-8")) if project.exists() else {}
    kinds = sorted(d["kind"] for d in data.get("documents", []))
    t.ok(data.get("format") == "prismnote" and data.get("version") == 1, "the file is a versioned prismnote document", {k: data.get(k) for k in ("format", "version")})
    t.ok(kinds == ["board", "text", "text"], "it holds the note, the code file and the board", kinds)
    board_doc = next((d for d in data.get("documents", []) if d["kind"] == "board"), {})
    t.ok(len(board_doc.get("board", {}).get("elements", [])) == 2, "the board's objects are stored")
    t.ok(not app.is_dirty("Untitled-1.md") and not app.is_dirty("Board 1"), "saving the project clears the unsaved marks", app.tabs())
    t.ok(app.page.locator('[data-testid="project-name"]').inner_text().strip() == "study.prismnote", "the sidebar shows the project name")

    # Close everything, then reopen the project from disk.
    app.page.click('[data-testid="save-menu"]')
    app.page.locator(".fo-menu-item", has_text="Close project").click()
    app.page.wait_for_selector('[data-testid="welcome"]')
    t.ok(app.tabs() == [], "closing the project empties the workspace")
    app.queue_open([project])
    app.page.keyboard.press("Control+o")
    app.page.wait_for_selector(".tab")
    app.page.wait_for_timeout(900)
    t.ok(sorted(app.tabs()) == ["Board 1", "Untitled-1.md", "search.py"], "reopening restores every document", app.tabs())
    t.ok(app.page.locator(".pane").count() == 2, "the split layout is restored")
    app.click_tab("Board 1")
    t.ok(app.objects() == count_before, "the board comes back with all its objects", app.status("count"))
    app.click_tab("Untitled-1.md")
    t.ok("Walk the list" in app.editor_text(), "the note's text is restored", app.editor_text()[:40])
    app.click_tab("search.py")
    t.ok(app.status("language") == "Python" and "def find" in app.editor_text(), "the linked code file is restored")

    # The reopened board is still fully editable.
    app.click_tab("Board 1")
    app.page.wait_for_timeout(200)
    shape = app.element_boxes()[1]
    app.drag(shape["x"] + shape["w"] / 2, shape["y"] + shape["h"] / 2, shape["x"] + shape["w"] / 2 + 80, shape["y"] + shape["h"] / 2)
    t.ok(app.element_boxes()[1]["x"] - shape["x"] > 60 and app.is_dirty("Board 1"), "the reopened board can be edited")

    # Damaged and foreign project files are refused without touching the workspace.
    broken = app.work / "broken.prismnote"
    broken.write_text('{"format": "prismnote", "version": 1, "documents": [', encoding="utf-8")
    app.queue_open([broken])
    app.page.keyboard.press("Control+o")
    t.ok(app.wait_toast("damaged"), "a damaged project reports an error", app.toasts())
    newer = app.work / "newer.prismnote"
    newer.write_text('{"format": "prismnote", "version": 99, "documents": []}', encoding="utf-8")
    app.queue_open([newer])
    app.page.keyboard.press("Control+o")
    t.ok(app.wait_toast("newer version"), "a project from a newer version is refused", app.toasts())
    t.ok(sorted(app.tabs()) == ["Board 1", "Untitled-1.md", "search.py"], "the open workspace is untouched by bad files", app.tabs())

    # Board data that is partly invalid loads what it can.
    partial = app.work / "partial.prismnote"
    partial.write_text(
        json.dumps(
            {
                "format": "prismnote",
                "version": 1,
                "documents": [
                    {
                        "id": "b1",
                        "kind": "board",
                        "name": "Rescued",
                        "board": {
                            "elements": [
                                {"id": "ok", "type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 120, "h": 60, "text": "Fine"},
                                {"id": "bad", "type": "wormhole", "x": "NaN"},
                                {"id": "ln", "type": "line", "x": 0, "y": 0, "w": 50, "h": 50, "end": {"id": "ghost", "side": "top"}},
                                "not even an object",
                            ]
                        },
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    app.queue_open([partial])
    app.page.keyboard.press("Control+o")
    app.page.locator('[data-action="discard"]').click()
    app.page.wait_for_timeout(700)
    t.ok(app.tabs() == ["Rescued"] and app.objects() == 2, "a partly invalid board loads its valid objects", (app.tabs(), app.status("count")))
    t.ok(app.wait_toast("skipped"), "and says what was skipped", app.toasts())


def test_safety_and_theme(app: App, t: Check) -> None:
    print("\nUnsaved-change prompts, themes, export")
    # With drafts switched off, closing asks about unsaved work instead of keeping it.
    app.reset({"theme": "dark", "libraryOpen": False, "keepDrafts": False})
    logo = app.js(
        """() => { const svg = document.querySelector('.welcome-logo svg').getBoundingClientRect(); const area = document.querySelector('.welcome').getBoundingClientRect();
          return { offCentre: Math.abs((svg.left + svg.width / 2) - (area.left + area.width / 2)), animated: getComputedStyle(document.querySelector('.welcome-logo .logo-strand')).animationName,
                   tile: getComputedStyle(document.querySelector('.welcome-logo .logo-tile')).fill }; }"""
    )
    t.ok(logo["offCentre"] < 2 and logo["animated"] == "logo-draw", "the welcome logo is centred and animated", logo)
    app.new_file("plaintext")
    app.type_in_editor("do not lose me")
    app.page.keyboard.press("Control+w")
    app.page.wait_for_selector(".confirm")
    t.ok("Save changes" in app.page.locator(".confirm").inner_text(), "closing an edited tab asks first")
    app.page.locator('[data-action="cancel"]').click()
    t.ok(app.tabs() == ["Untitled-1.txt"], "Cancel keeps the tab open", app.tabs())
    target = app.work / "kept.txt"
    app.queue_save(target)
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="save"]').click()
    app.page.wait_for_selector('[data-testid="welcome"]')
    t.ok(target.exists() and target.read_text(encoding="utf-8") == "do not lose me", "Save in the prompt writes the file, then closes")

    # A cancelled Save As must not close the tab or write anything.
    app.new_file("plaintext")
    app.type_in_editor("still here")
    app.queue_save(None)
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="save"]').click()
    app.page.wait_for_timeout(300)
    t.ok(app.tabs() == ["Untitled-1.txt"], "cancelling the save dialog keeps the document open", app.tabs())
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="discard"]').click()
    app.page.wait_for_selector('[data-testid="welcome"]')

    # A read-only file cannot be overwritten, and the edit is kept.
    locked = app.work / "locked.txt"
    locked.write_text("original", encoding="utf-8")
    os.chmod(locked, 0o444)
    app.queue_open([locked])
    app.page.keyboard.press("Control+o")
    app.page.wait_for_selector(".tab")
    app.type_in_editor("changed ")
    app.page.keyboard.press("Control+s")
    t.ok(app.wait_toast("Could not save locked.txt"), "a failed save is reported", app.toasts())
    t.ok(locked.read_text(encoding="utf-8") == "original" and app.is_dirty("locked.txt"), "the file is untouched and the edit stays unsaved")
    os.chmod(locked, 0o666)
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="discard"]').click()

    # Closing the window with unsaved work asks first.
    app.new_file("plaintext")
    app.type_in_editor("unsaved at quit")
    app.page.click('.wincontrols button[aria-label="Close"]')
    app.page.wait_for_selector(".confirm")
    t.ok("Untitled-1.txt" in app.page.locator(".confirm").inner_text(), "closing the window lists unsaved documents")
    app.page.locator('[data-action="cancel"]').click()
    app.page.wait_for_timeout(300)
    t.ok(app.tabs() == ["Untitled-1.txt"], "Cancel keeps the window and the document", app.tabs())
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="discard"]').click()
    app.page.wait_for_selector('[data-testid="welcome"]')

    # Recent files lead back to earlier work.
    recents = app.js("() => [...document.querySelectorAll('[data-recent]')].map(e => e.dataset.recent)")
    t.ok(any(r.endswith("kept.txt") for r in recents), "saved files appear under Recent", recents)
    app.page.locator('[data-recent$="kept.txt"]').click()
    app.page.wait_for_selector(".tab")
    t.ok(app.active_tab() == "kept.txt" and "do not lose me" in app.editor_text(), "a recent file reopens with its content")
    app.page.keyboard.press("Control+w")

    # Themes.
    t.ok(app.js("() => document.documentElement.dataset.theme") == "dark", "starts in the dark theme")
    dark_bg = app.js("() => getComputedStyle(document.body).backgroundColor")
    app.page.click('[data-testid="theme"]')
    app.page.wait_for_timeout(200)
    light_bg = app.js("() => getComputedStyle(document.body).backgroundColor")
    t.ok(app.js("() => document.documentElement.dataset.theme") == "light" and dark_bg != light_bg, "the theme switch changes the whole app", (dark_bg, light_bg))
    brand = app.js("() => getComputedStyle(document.querySelector('.brand .logo-tile')).fill")
    t.ok(brand == "rgb(255, 255, 255)" and logo["tile"] != brand, "the logo follows the theme", (logo["tile"], brand))
    app.page.click('[data-testid="start-board"]')
    app.page.wait_for_selector('[data-testid="board-canvas"]')
    canvas_bg = app.js("() => getComputedStyle(document.querySelector('[data-testid=\"board-canvas\"]')).backgroundColor")
    t.ok(canvas_bg == "rgb(248, 249, 251)", "the canvas follows the light theme", canvas_bg)
    app.shot("light-board")
    app.page.keyboard.press("Control+w")
    app.page.wait_for_selector('[data-testid="welcome"]')
    app.page.reload()
    app.page.wait_for_selector('[data-testid="welcome"]')
    t.ok(app.js("() => document.documentElement.dataset.theme") == "light", "the theme is remembered after a restart")
    app.shot("light-welcome")

    # Export a template in every format.
    app.page.click('[data-testid="start-board"]')
    app.page.wait_for_selector('[data-testid="board-canvas"]')
    app.page.click('[data-testid="open-templates"]')
    app.page.click('[data-template="learning"]')
    app.page.wait_for_timeout(800)
    magic = {"png": b"\x89PNG\r\n\x1a\n", "svg": b"<?xml", "pdf": b"%PDF-1.4"}
    for fmt in ("png", "svg", "pdf"):
        out = app.work / f"board.{fmt}"
        app.page.click('[data-testid="open-export"]')
        app.page.locator('[data-testid="export-popover"] .fo-seg-item', has_text=fmt.upper()).click()
        app.queue_save(out)
        app.page.click('[data-testid="export-run"]')
        ok = app.wait_toast(f"Exported board.{fmt}", timeout=15000)
        size = out.stat().st_size if out.exists() else 0
        t.ok(ok and out.exists() and out.read_bytes().startswith(magic[fmt]) and size > 2000, f"export to {fmt.upper()} writes a valid file", (ok, size))
        app.page.wait_for_timeout(200)
    svg = (app.work / "board.svg").read_text(encoding="utf-8") if (app.work / "board.svg").exists() else ""
    t.ok("binary_search" in svg and "How binary search works" in svg, "the SVG keeps text as text")
    pdf = (app.work / "board.pdf").read_bytes() if (app.work / "board.pdf").exists() else b""
    t.ok(pdf.rstrip().endswith(b"%%EOF") and b"/FlateDecode" in pdf, "the PDF is complete")


def test_drafts(app: App, t: Check) -> None:
    print("\nDrafts: unsaved work survives a crash")
    app.reset()
    app.page.click('[data-testid="start-note"]')
    app.type_in_editor("# Trip plan\n\nBook the train before Friday.")
    try:
        app.page.locator('[data-testid="status-draft"]', has_text="Draft saved").wait_for(timeout=4000)
        saved_alone = True
    except Exception:
        saved_alone = False
    t.ok(saved_alone, "a draft is written on its own a moment after typing", app.status("draft"))

    app.page.keyboard.press("Control+Shift+n")
    app.page.wait_for_selector('[data-testid="board-canvas"]')
    app.page.keyboard.press("r")
    app.drag(200, 200, 380, 300)
    app.page.mouse.dblclick(app.canvas()["x"] + 290, app.canvas()["y"] + 250)
    app.page.wait_for_timeout(150)
    app.page.keyboard.insert_text("Station")
    app.page.keyboard.press("Escape")
    app.page.keyboard.press("o")
    app.click_canvas(600, 250)
    app.page.keyboard.press("c")
    app.drag(290, 250, 600, 250)
    t.ok(app.objects() == 3, "a small diagram is drawn", app.status("count"))
    app.page.wait_for_timeout(1500)

    app.crash_and_restart()
    t.ok(app.tabs() == ["Untitled-1.md", "Board 1"], "after a crash both documents are back", app.tabs())
    t.ok(app.is_dirty("Untitled-1.md") and app.is_dirty("Board 1"), "and are still marked unsaved")
    t.ok(app.wait_toast("Restored 2 unsaved drafts"), "the app says what it restored", app.toasts())
    t.ok(app.objects() == 3 and any("Station" in b["text"] for b in app.element_boxes()), "the diagram is intact", app.status("count"))
    line = app.element_boxes()[2]
    app.drag(600, 250, 640, 420)
    moved = app.element_boxes()[2]
    t.ok((line["w"], line["h"]) != (moved["w"], moved["h"]), "its connector is still attached after the restore", (line, moved))
    app.click_tab("Untitled-1.md")
    t.ok("Book the train before Friday." in app.editor_text(), "the note's text is intact", app.editor_text())

    # Closing without saving is the one thing that discards a draft.
    app.page.keyboard.press("Control+w")
    app.page.locator('[data-action="discard"]').click()
    app.page.wait_for_timeout(200)
    app.flush_drafts()
    app.crash_and_restart()
    t.ok(app.tabs() == ["Board 1"], "a document closed without saving does not come back", app.tabs())

    # Unsaved edits to a real file are kept too, and the file is left alone until saved.
    real = app.work / "report.txt"
    real.write_text("first draft", encoding="utf-8")
    app.queue_open([real])
    app.page.keyboard.press("Control+o")
    app.page.locator(".tab", has_text="report.txt").wait_for()
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+Home")
    app.page.keyboard.insert_text("EDITED ")
    app.page.wait_for_timeout(1500)
    app.crash_and_restart()
    app.click_tab("report.txt")
    t.ok("EDITED first draft" in app.editor_text() and app.is_dirty("report.txt"), "unsaved edits to a file come back", app.editor_text())
    t.ok(real.read_text(encoding="utf-8") == "first draft", "while the file on disk is untouched")
    app.page.click(".text-pane .cm-content")
    app.page.keyboard.press("Control+s")
    app.page.wait_for_timeout(400)
    t.ok(real.read_text(encoding="utf-8") == "EDITED first draft" and not app.is_dirty("report.txt"), "saving writes the restored edits")
    app.flush_drafts()
    app.crash_and_restart()
    app.click_tab("report.txt")
    t.ok(not app.is_dirty("report.txt") and "EDITED first draft" in app.editor_text(), "once saved it reopens clean from the file")
    app.shot("drafts-restored")


def test_file_association(app: App, t: Check) -> None:
    """Explorer opens a `.prismnote` by starting the app with the path as its argument."""
    if not app.exe:
        print("\nFile association: skipped (needs --exe)")
        return
    print("\nFile association: opening files through the executable")
    app.reset()
    project = app.work / "from-explorer.prismnote"
    project.write_text(
        json.dumps(
            {
                "format": "prismnote",
                "version": 1,
                "documents": [
                    {"id": "n1", "kind": "text", "name": "Readme.md", "path": None, "language": "markdown", "content": "# Opened from Explorer\n"},
                    {"id": "b1", "kind": "board", "name": "Sketch", "board": {"elements": [{"id": "s", "type": "shape", "shape": "ellipse", "x": 0, "y": 0, "w": 90, "h": 90, "text": "Hi"}]}},
                ],
            }
        ),
        encoding="utf-8",
    )
    # The app is already running, so this second launch must hand the file over and exit.
    second = subprocess.run([str(app.exe), str(project)], timeout=20)
    t.ok(second.returncode == 0, "a second launch exits cleanly", second.returncode)
    try:
        app.page.locator(".tab", has_text="Readme.md").wait_for(timeout=8000)
    except Exception:
        pass
    t.ok(sorted(app.tabs()) == ["Readme.md", "Sketch"], "the running window opens the project it was handed", app.tabs())
    t.ok(app.page.locator('[data-testid="project-name"]').inner_text().strip() == "from-explorer.prismnote", "and shows it as the open project")
    plain = app.work / "handed.rs"
    plain.write_text("fn main() {}\n", encoding="utf-8")
    subprocess.run([str(app.exe), str(plain)], timeout=20)
    try:
        app.page.locator(".tab", has_text="handed.rs").wait_for(timeout=8000)
    except Exception:
        pass
    t.ok("handed.rs" in app.tabs(), "ordinary files handed to a running window open as tabs", app.tabs())


TESTS = [
    test_code_files,
    test_open_files,
    test_editing_tools,
    test_board,
    test_library_and_templates,
    test_integration_and_project,
    test_safety_and_theme,
    test_drafts,
    test_file_association,
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--exe", type=Path, help="FlowOra executable to start for the run")
    parser.add_argument("--only", help="run only tests whose name contains this text")
    parser.add_argument("--keep", action="store_true", help="keep the scratch folder")
    parser.add_argument("--visible", action="store_true", help="show the test window on screen (it is kept off screen by default)")
    args = parser.parse_args()

    process = None
    launch_project = None
    work = Path(tempfile.mkdtemp(prefix="flowora-e2e-"))
    t = Check()
    try:
        if args.exe:
            exe = args.exe.resolve()
            if cdp_ready():
                print(f"Port {PORT} is already in use; close the running FlowOra first.")
                return 2
            # Start the way Explorer does for a double-clicked project: with the file as an argument.
            launch_project = work / "launch.prismnote"
            launch_project.write_text(
                json.dumps({"format": "prismnote", "version": 1, "documents": [{"id": "n", "kind": "text", "name": "Launched.md", "language": "markdown", "content": "hello"}]}),
                encoding="utf-8",
            )
            env = {**os.environ, "FLOWORA_E2E_PORT": str(PORT), "FLOWORA_DATA_DIR": str(work / "data")}
            if not args.visible:
                # Off screen and unfocused: the run does not interrupt whoever is at the computer,
                # and their mouse cannot wander into the tests.
                env["FLOWORA_E2E_OFFSCREEN"] = "1"
            process = subprocess.Popen([str(exe), str(launch_project)], env=env)
        if not wait_for_cdp(40):
            print(f"FlowOra is not reachable on port {PORT}. Start it with FLOWORA_E2E_PORT={PORT}, or pass --exe.")
            return 2

        with sync_playwright() as p:
            errors: list[str] = []

            def attach() -> Page:
                browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{PORT}")
                pg = next(pg for ctx in browser.contexts for pg in ctx.pages if not pg.url.startswith("devtools"))
                pg.set_default_timeout(8000)
                pg.on("pageerror", lambda e: errors.append(str(e)))
                return pg

            page = attach()
            # The tests change settings; put the user's own back afterwards.
            kept_settings = page.evaluate("() => JSON.stringify(Object.entries(localStorage))")
            app = App(page, work, args.exe.resolve() if args.exe else None)

            if launch_project:
                print("\nLaunching with a project file")
                try:
                    page.locator(".tab", has_text="Launched.md").wait_for(timeout=10000)
                except Exception:
                    pass
                t.ok(app.tabs() == ["Launched.md"], "starting with a .prismnote argument opens that project", app.tabs())

            for test in TESTS:
                if args.only and args.only not in test.__name__:
                    continue
                try:
                    test(app, t)
                except Exception:
                    t.failed.append(f"{test.__name__} crashed")
                    print(f"  FAIL  {test.__name__} crashed")
                    traceback.print_exc()
                    try:
                        app.shot(f"crash-{test.__name__}")
                    except Exception:
                        pass
            if process and (not args.only or args.only in "quit_and_relaunch"):
                # Close the window for real and start again: drafts must carry over.
                print("\nDrafts: closing the app and opening it again")
                try:
                    app.reset()
                    app.page.click('[data-testid="start-note"]')
                    app.type_in_editor("left open when the app was closed")
                    app.page.click('.wincontrols button[aria-label="Close"]')
                    try:
                        process.wait(timeout=10)
                        closed = True
                    except subprocess.TimeoutExpired:
                        closed = False
                    t.ok(closed and process.returncode == 0, "the window closes straight away, without a save prompt", process.returncode)
                    time.sleep(0.5)
                    process = subprocess.Popen([str(args.exe.resolve())], env=env)
                    t.ok(wait_for_cdp(40), "the app starts again")
                    app.page = attach()
                    app.page.locator(".tab").first.wait_for(timeout=10000)
                    t.ok(app.tabs() == ["Untitled-1.md"] and app.is_dirty("Untitled-1.md"), "the unsaved note is there when the app is opened again", app.tabs())
                    t.ok("left open when the app was closed" in app.editor_text(), "with its text", app.editor_text())
                except Exception:
                    t.failed.append("quit and relaunch crashed")
                    traceback.print_exc()
            if not args.only:
                t.ok(not errors, "no uncaught errors in the app", errors[:3])
            # Leave nothing behind: no drafts, and the settings the user had before.
            try:
                app.js("() => window.__floworaE2E.resetSession()")
                app.js("entries => { localStorage.clear(); for (const [k, v] of JSON.parse(entries)) localStorage.setItem(k, v); }", kept_settings)
                # Test files must not linger in the user's list of recent files.
                app.js(
                    """() => { try { const recents = JSON.parse(localStorage.getItem('flowora.recents') || '[]');
                         localStorage.setItem('flowora.recents', JSON.stringify(recents.filter(r => !/[\\\\/]flowora-(e2e|dbg|shot)-/.test(r.path)))); } catch (e) {} }"""
                )
                app.page.reload()
            except Exception:
                pass
    finally:
        if process:
            process.terminate()
            try:
                process.wait(timeout=10)
            except Exception:
                process.kill()
        if not args.keep:
            shutil.rmtree(work, ignore_errors=True)

    print(f"\n{len(t.passed)} passed, {len(t.failed)} failed")
    for label in t.failed:
        print(f"  - {label}")
    return 1 if t.failed else 0


if __name__ == "__main__":
    sys.exit(main())

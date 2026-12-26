#!/usr/bin/env python3
"""UserPromptSubmit hook: title a session after the nib command it is running.

    /nib:implement #42          ->  Implement: #42 <issue title>
    /nib:implement path/to.md   ->  Implement: <the file's first heading>
    /nib:sketch dark mode       ->  Sketch: Dark mode
    /nib:outline, after it      ->  Outline: Dark mode

A title this hook set is replaced by the next nib command in the session; a
command given no subject keeps the previous one. A title the user chose is
kept. Any failure leaves the title alone: this hook never blocks a prompt.

Each nib command it sees is appended to nib-session-title.log in the system
temp directory, with the title it set or the reason it set none.
"""

import json
import os
import re
import subprocess
import sys
import tempfile
import time

COMMANDS = {"setup", "sketch", "experiment", "outline", "implement", "triage", "retro", "report-bug", "user-story", "vibe", "documentation"}


def label(command):
    return command.replace("-", " ").capitalize()


OWN_TITLE = re.compile(r"(?:%s)(?:: (.+))?$" % "|".join(sorted(map(label, COMMANDS))))
MAX_LENGTH = 70
LOG = os.path.join(tempfile.gettempdir(), "nib-session-title.log")


def log(event, outcome):
    try:
        mode = "w" if os.path.exists(LOG) and os.path.getsize(LOG) > 200_000 else "a"
        with open(LOG, mode, encoding="utf-8") as file:
            entry = {
                "time": time.strftime("%Y-%m-%d %H:%M:%S"),
                "outcome": outcome,
                "prompt": event.get("prompt", "")[:160],
                "had_title": event.get("session_title"),
            }
            file.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except OSError:
        pass


def issue_title(reference, cwd):
    try:
        result = subprocess.run(
            ["gh", "issue", "view", reference, "--json", "title", "--jq", ".title"],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=4,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return result.stdout.strip() if result.returncode == 0 else ""


def tracker_file(path, cwd):
    """A local issue's text. An outline is on its feature's branch, named after its folder."""
    try:
        with open(os.path.join(cwd, path), encoding="utf-8") as file:
            return file.read()
    except OSError:
        pass
    branch = os.path.basename(os.path.dirname(path))
    if not branch or not path.endswith(".md"):
        return ""
    try:
        result = subprocess.run(
            ["git", "show", f"{branch}:./{path}"], cwd=cwd, capture_output=True, text=True, timeout=4
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return result.stdout if result.returncode == 0 else ""


def first_heading(text):
    return next((line.lstrip("#").strip() for line in text.splitlines() if line.startswith("#")), "")


def subject(args, cwd):
    """What the command is about: an issue, a tracker file, or the words given."""
    url = re.match(r"https://github\.com/\S+/(?:issues|pull)/(\d+)", args)
    number = re.match(r"#?(\d+)\b", args)
    if url or number:
        reference = url.group(0) if url else number.group(1)
        name = issue_title(reference, cwd)
        return f"#{(url or number).group(1)} {name}".strip()
    words = args.split()
    text = tracker_file(words[0], cwd) if words else ""
    if text:
        return first_heading(text) or words[0]
    about = " ".join(words)
    # "a cool cat" reads as a title once capitalised; "iOS widget" already does.
    return about[:1].upper() + about[1:] if words and words[0].islower() else about


def command_in(prompt):
    """The nib command a prompt runs, as typed or as an expanded command block."""
    typed = re.search(r"(?m)^[ \t]*/nib:([a-z-]+)[ \t]*([^\n]*)", prompt)
    if typed:
        return typed.group(1), typed.group(2).strip()
    block = re.search(r"<command-name>/?nib:([a-z-]+)</command-name>", prompt)
    if block:
        args = re.search(r"(?s)<command-args>(.*?)</command-args>", prompt)
        return block.group(1), args.group(1).strip() if args else ""
    return None, ""


def main():
    event = json.load(sys.stdin)
    prompt = event.get("prompt", "")
    if "nib:" not in prompt:
        return
    command, args = command_in(prompt)
    if command not in COMMANDS:
        return log(event, "no nib command to title")
    own = OWN_TITLE.match(event.get("session_title") or "")
    if event.get("session_title") and not own:
        return log(event, "kept the user's title")
    # An issue's name already says "Feature:" (once "Outline:") or "Story:"; the command name replaces it.
    about = re.sub(r"(?i)^(#\d+ )?(?:feature|outline|story):\s*", r"\1", subject(args, event.get("cwd") or "."))
    if not about and own:
        about = own.group(1) or ""
    title = f"{label(command)}: {about}" if about else label(command)
    if len(title) > MAX_LENGTH:
        title = title[: MAX_LENGTH - 1].rstrip() + "…"
    log(event, title)
    json.dump({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "sessionTitle": title}}, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass

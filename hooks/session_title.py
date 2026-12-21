#!/usr/bin/env python3
"""UserPromptSubmit hook: title a session after the nib command that starts it.

    /nib:write #42          ->  Write: #42 <issue title>
    /nib:write path/to.md   ->  Write: <the file's first heading>
    /nib:sketch dark mode   ->  Sketch: dark mode

A session that already has a custom title keeps it. Any failure leaves the
title alone: this hook never blocks a prompt.
"""

import json
import os
import re
import subprocess
import sys

# retro is left out: it looks back over a session that is about something else.
COMMANDS = {"setup", "sketch", "doodle", "outline", "write", "triage"}
MAX_LENGTH = 70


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


def first_heading(path):
    try:
        with open(path, encoding="utf-8") as file:
            for line in file:
                if line.startswith("#"):
                    return line.lstrip("#").strip()
    except OSError:
        pass
    return ""


def subject(args, cwd):
    """What the command is about: an issue, a tracker file, or the words given."""
    url = re.match(r"https://github\.com/\S+/(?:issues|pull)/(\d+)", args)
    number = re.match(r"#?(\d+)\b", args)
    if url or number:
        reference = url.group(0) if url else number.group(1)
        name = issue_title(reference, cwd)
        return f"#{(url or number).group(1)} {name}".strip()
    words = args.split()
    if words and os.path.isfile(os.path.join(cwd, words[0])):
        return first_heading(os.path.join(cwd, words[0])) or words[0]
    return " ".join(words)


def main():
    event = json.load(sys.stdin)
    if event.get("session_title"):
        return
    match = re.match(r"\s*/nib:([a-z-]+)[ \t]*([^\n]*)", event.get("prompt", ""))
    if not match or match.group(1) not in COMMANDS:
        return
    command, args = match.group(1), match.group(2).strip()
    # An outline's name already says "Outline:"; the command name replaces it.
    about = re.sub(r"(?i)^(#\d+ )?outline:\s*", r"\1", subject(args, event.get("cwd") or "."))
    title = f"{command.capitalize()}: {about}" if about else command.capitalize()
    if len(title) > MAX_LENGTH:
        title = title[: MAX_LENGTH - 1].rstrip() + "…"
    json.dump({"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "sessionTitle": title}}, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass

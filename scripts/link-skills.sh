#!/usr/bin/env bash
set -euo pipefail

# Dev loop: symlinks every skill into the personal skill directories, so edits
# in this repository are live in the next agent session. Personal skills win over
# plugin skills with the same name, so this shadows an installed nib plugin.
#   ~/.agents/skills: Copilot CLI, Codex, other Agent Skills harnesses
#   ~/.claude/skills: Claude Code
# Re-run after adding, renaming, or removing a skill.

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DESTS=("$HOME/.agents/skills" "$HOME/.claude/skills")

for DEST in "${DESTS[@]}"; do
  mkdir -p "$DEST"

  # Drop links to skills that no longer exist in this repository.
  for link in "$DEST"/*; do
    [ -L "$link" ] || continue
    case "$(readlink "$link")" in
      "$REPO"/skills/*) [ -e "$link" ] || { rm "$link"; echo "removed stale $(basename "$link") ($DEST)"; } ;;
    esac
  done

  for skill_md in "$REPO"/skills/*/SKILL.md; do
    [ -e "$skill_md" ] || continue
    src="$(dirname "$skill_md")"
    name="$(basename "$src")"
    target="$DEST/$name"
    if [ -e "$target" ] && [ ! -L "$target" ]; then
      echo "skip $name: $target exists and is not a symlink" >&2
      continue
    fi
    ln -sfn "$src" "$target"
    echo "linked $name ($DEST)"
  done
done

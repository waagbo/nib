#!/usr/bin/env bash
set -euo pipefail

# Dev loop for Copilot CLI: symlinks every skill into ~/.agents/skills, so edits
# in this repository are live in the next agent session. There, personal skills
# win over plugin skills with the same name, so this shadows an installed nib
# plugin. Re-run after adding, renaming, or removing a skill.
#
# Claude Code needs no links: run `claude --plugin-dir <this repository>`. Linked
# skills lose the `nib:` prefix the skills call each other by, and a linked
# `code-review` hides the built-in one. Links an earlier version of this script
# left in ~/.claude/skills are removed.

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/.agents/skills"
mkdir -p "$DEST"

for link in "$DEST"/* "$HOME/.claude/skills"/*; do
  [ -L "$link" ] || continue
  case "$(readlink "$link")" in
    "$REPO"/skills/*) ;;
    *) continue ;;
  esac
  # Keep a link in DEST while its skill still exists in this repository.
  if [ "$(dirname "$link")" = "$DEST" ] && [ -e "$link" ]; then continue; fi
  rm "$link"
  echo "removed $link"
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

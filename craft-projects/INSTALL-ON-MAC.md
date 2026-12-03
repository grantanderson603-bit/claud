# Install Craft Anything on your Mac (for every code project)

Craft Anything: <https://github.com/storytold/craft-anything> (MIT / Apache-2.0, early alpha).

These steps install the app and its command-line tool once, then register it with
Claude Code at the **user level** (`~/.claude.json` + `~/.claude/skills/`), so it's
available in every project you open, not just one folder.

## 1. Prerequisite: Claude Code, signed in

Craft Anything doesn't include an AI model. It runs your own `claude` program as the builder.

```bash
claude --version
```

```bash
claude auth status
```

If you're not signed in: `claude auth login`.

## 2. Install the app (includes the CLI)

Download `craft-anything-<ver>-macos-universal.dmg` from
<https://github.com/storytold/craft-anything/releases/latest>, open it, and drag
**Craft Anything** to **Applications**. It's signed and notarized.

## 3. Put the CLI on your PATH

```bash
mkdir -p ~/.local/bin
```

```bash
ln -sf "/Applications/Craft Anything.app/Contents/MacOS/craft-anything-cli" ~/.local/bin/craft-anything-cli
```

```bash
grep -q 'HOME/.local/bin' ~/.zshrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```

Open a new terminal window, then:

```bash
craft-anything-cli --version
```

## 4. Run setup (connects it to Claude Code globally)

Preview first. Nothing is written:

```bash
craft-anything-cli setup --client claude_code --dry-run
```

Apply it (backs up `~/.claude.json` to `~/.claude.json.craft-anything.backup`):

```bash
craft-anything-cli setup --client claude_code
```

To connect every coding app it finds (Cursor, Codex, …) instead:

```bash
craft-anything-cli setup --all-detected
```

## 5. Check the install, then restart Claude Code

```bash
craft-anything-cli doctor
```

It should end with `healthy`. Ghidra is optional: it gives Deep mode better
decompiled code (`brew install --cask ghidra`).

To remove it later: `craft-anything-cli uninstall`.

# Handy Writer

**A local-first writing app for long-form text.** Your writing lives as plain Markdown files in a folder you choose, so it works side by side with Obsidian and git. AI is optional.

[한국어](README.ko.md) · [Website](https://handywriter.handykang.com/) · [Download](https://github.com/gyeongseokKang/handy-writer/releases/latest) · [Feature reference (Korean)](docs/reference.md)

<p align="center"><img src="src/renderer/src/shared/assets/help/overview.webp" alt="Handy Writer: folder tree, tabs, properties, editor and the links panel" /></p>

## Why

- **Your files stay yours.** Notes are `.md` files in a folder. Parts you did not touch are saved byte for byte, so git diffs stay clean.
- **Built for long writing.** Group a folder into a manuscript, see A4 page counts and page breaks, track words written today and your streak, and set length goals.
- **Safe by default.** Browse every git commit as a version of your note, and your text survives failed saves and external edits.
- **AI when you want it.** Use your own Claude Code login, an Anthropic API key, or a local model through any OpenAI-compatible server such as Ollama. Nothing runs unless you ask.

## Features

- **Writing**: slash menu, callouts, tables, code blocks with syntax highlighting, footnotes, find and replace, split view, tabs, outline, focus mode, typewriter scroll, read aloud.
- **Linking**: `[[wiki links]]`, backlinks, tags with suggestions, a link graph, and transclusion with `![[note#heading]]`.
- **Images**: embed, crop, place side by side, and download all attachments of a note as a zip.
- **Export**: Markdown, HTML, PDF, Word (.docx) and rich-text copy, with paper size, font size, margins and page numbers.
- **Templates**: define reusable blocks once and call them from the slash menu or the AI panel.
- **Interface languages**: 한국어 · English · 日本語 · 简体中文.
- **Korean writing tools** (shown only when the interface is Korean): spell check, style polish, consistent spelling, and manuscript-paper (원고지) counts.

See the [feature reference](docs/reference.md) for everything, including keyboard shortcuts and how each feature works (written in Korean).

## Install

Download the latest macOS (Apple Silicon) build from [Releases](https://github.com/gyeongseokKang/handy-writer/releases/latest). The app updates itself.

The app is not notarized. If macOS says it is damaged, move it to `/Applications` and run:

```bash
xattr -cr "/Applications/Handy Writer.app"
```

Windows and Linux builds are configured (`pnpm build:win`, `pnpm build:linux`) but are not published or tested yet. Build them from source if you want to try.

## Connect AI

Open the **AI** tab and choose **AI connection**:

| Connection | You need | Notes |
| --- | --- | --- |
| Claude Code (this computer) | The `claude` CLI, logged in | Default. Supports web search and reading project folders |
| Anthropic API key | An API key | Billed by usage |
| OpenAI-compatible | Server address, model name, optional key | Ollama, LM Studio, OpenAI. Local models keep your text on your machine |

API keys are encrypted with the operating system keychain (Electron `safeStorage`), kept outside your notes folder, and never sent back to the UI.

## Develop

```bash
pnpm install
pnpm dev          # run the app
pnpm typecheck    # type check
pnpm test         # unit tests
pnpm build        # production build
```

Node 22 and pnpm are required. End-to-end tests drive the real app with Playwright (`pnpm test:e2e:*`; on Linux run them under `xvfb-run -a`). The structure, scripts, translation workflow and release process are in the [reference](docs/reference.md#개발).

Screen text is translated through Korean source strings, so adding a language is mostly adding translations. See "번역(i18n)" in the reference.

## Contributing

This is a tool I use every day and I maintain it as I go. Issues and pull requests are welcome, but replies may take a while. Small, focused changes with tests are easiest to merge.

## License

[MIT](LICENSE)

# Tooling Setup & Configuration Guide

**Project:** CoreBank  
**Root Path:** `C:\Incedo Project\CoreBank`  
**Generated At:** 2026-11-13  

This document tracks the installation, configuration, verification, and runtime requirements for all external tools, agent skills, MCP servers, and design systems configured for CoreBank.

---

## 1. Tooling Inventory & Status Summary

| # | Tool / Integration | Type | Scope | Status | Verification Method |
|---|--------------------|------|-------|--------|---------------------|
| 1 | **GSD for Antigravity** | Workflow / Rules / Subagents / Skills | Project Workspace | **Verified** | All 5 validators passed (`validate-all.ps1`); 27 workflows, 46 native skills, 7 subagents, `PROJECT_RULES.md` active |
| 2 | **Context7** | Model Context Protocol (MCP) Server | Project & Global | **Verified & Live-Tested** | Stdio transport (`context7-mcp --transport stdio`); registered in global `agy` config; live documentation queries tested (`resolve-library-id` & `query-docs`) |
| 3 | **Playwright CLI** | Automation CLI & Agent Skill | Global CLI & Workspace Skill | **Verified & Live-Tested** | Global CLI `0.1.24` installed; Chromium browser binaries (`chromium-1254`) installed; live browser session tested (`open` -> `snapshot` -> `close`) |
| 4 | **CodeRabbit Skills & Plugin** | Agent Skills, Agents & Plugin | Workspace Plugin & Skills | **Verified** | Validated with `agy plugin validate`; skills in `.agents/skills/`, repaired subagents in `.agents/agents/` |
| 5 | **Vercel Web Design Guidelines** | Agent Skill | Project Workspace | **Verified** | Installed in `.agents/skills/web-design-guidelines/` with bundled offline reference rulebook |
| 6 | **Taste Skill** | Anti-Slop Frontend Skill | Project Workspace | **Verified** | Installed in `.agents/skills/design-taste-frontend/` & `taste-skill/` with complete reference library |
| 7 | **Awesome Design.md (Mercury)** | Banking UI Design System | Project Root | **Verified** | `DESIGN.md` (568 lines) placed in root; tokens for ink-violet night palette, indigo action pill, light canvas active |

---

## 2. Detailed Configuration & File Locations

### 1. GSD for Antigravity
* **Source:** [https://github.com/toonight/get-shit-done-for-antigravity](https://github.com/toonight/get-shit-done-for-antigravity)
* **Installation Location:**
  * Workflows: `.agent/workflows/` (27 workflow commands including `new-project.md`, `plan.md`, `execute.md`, `verify.md`, `map.md`)
  * Native Skills: `.agents/skills/` (46 total skills: 27 migrated workflow playbooks + 12 original GSD skills + external tool skills)
  * Subagent Prompts: `.agents/agents/` (5 GSD agents: `gsd-planner.md`, `gsd-executor.md`, `gsd-verifier.md`, `gsd-debugger.md`, `gsd-researcher.md` + 2 CodeRabbit personas)
  * Rules & Guidelines: `PROJECT_RULES.md`, `GSD-STYLE.md`, `.gemini/GEMINI.md`, `model_capabilities.yaml`
  * Templates & Examples: `.gsd/templates/`, `.gsd/examples/`
* **Antigravity Status:** Fully available. Invocable via native slash-command skills (`/new-project`, `/plan`), workflow playbooks, or agent rule matching.

### 2. Context7 (MCP Server)
* **Source:** [https://context7.com/](https://context7.com/)
* **Package:** `@upstash/context7-mcp` (v4.6.0) installed globally via npm.
* **Configurations:**
  * Plugin Manifest: `.agents/plugins/context7/plugin.json`
  * Plugin MCP Config: `.agents/plugins/context7/mcp_config.json`
  * Project Root MCP Config: `mcp_config.json`
  * Gemini MCP Config: `.gemini/mcp_config.json`
* **Transport Configured:**
  * **Stdio (Local):** `context7-mcp --transport stdio` (Runs locally without network latency or static key dependency)
* **Antigravity Global Registration:** Registered in `agy` global MCP config via `agy mcp add context7 context7-mcp --transport stdio`.
* **Authentication & Rate Limits:**
  * Free usage supported without an API key (rate-limited by IP).
  * Optional: An API key from [context7.com/dashboard](https://context7.com/dashboard) can be supplied via environment variable `CONTEXT7_API_KEY` for higher limits.
* **Verification:** Tested live through MCP protocol; both `resolve-library-id` and `query-docs` successfully return live framework documentation.

### 3. Playwright CLI
* **Source:** [https://github.com/microsoft/playwright-cli](https://github.com/microsoft/playwright-cli)
* **Package:** `@playwright/cli` (v0.1.24) installed globally (`C:\Users\Krupa\AppData\Roaming\npm\playwright-cli`).
* **Browser Binaries:** Chromium browser binaries (`chromium-1254`) installed at `C:\Users\Krupa\AppData\Local\ms-playwright\chromium-1254`.
* **Agent Skill Location:** `.agents/skills/playwright-cli/`
  * `SKILL.md` (Main command reference and usage patterns)
  * `references/` (`element-attributes.md`, `playwright-tests.md`, `request-mocking.md`, `running-code.md`, `session-management.md`, `storage-state.md`, `test-generation.md`, `tracing.md`, `video-recording.md`)
* **Verification:** `playwright-cli --version` confirmed `0.1.24`. Live browser launch, snapshot generation, and teardown tested successfully.

### 4. CodeRabbit Skills & Integration
* **Source:** [https://github.com/coderabbitai/skills](https://github.com/coderabbitai/skills)
* **Installation Locations:**
  * Antigravity Plugin: `.agents/plugins/coderabbit/plugin.json` (Validated: 3 skills, 2 agents)
  * Agent Skills:
    * `.agents/skills/code-review/` (`SKILL.md`, references for CLI workflows, sandbox recovery)
    * `.agents/skills/autofix/` (`SKILL.md`, `github.md`)
    * `.agents/skills/coderabbit-config/` (`SKILL.md`)
  * Agent Personas:
    * `.agents/agents/code-reviewer.md` (Repaired frontmatter: `subagent: true`, declared `tools:`, `Return Contract`)
    * `.agents/agents/autofix.md` (Repaired frontmatter: `subagent: true`, declared `tools:`, `Return Contract`)
* **Authentication Note:** CodeRabbit CLI (`coderabbit`) is optional for offline review prompts; when connected to GitHub/GitLab repositories for remote pull request reviews, authentication is performed via `coderabbit auth login`.

### 5. Vercel Web Design Guidelines
* **Source:** [https://github.com/vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills)
* **Installation Location:** `.agents/skills/web-design-guidelines/`
  * `SKILL.md`
  * `references/command.md` (Complete offline rulebook covering Accessibility, Focus States, Forms, Animation, Typography, Content Handling, Images, Performance, Safe Areas, Dark Mode, and Anti-patterns)
* **Antigravity Status:** Active and available immediately via skill auto-discovery.

### 6. Taste Skill (Anti-Slop Frontend)
* **Source:** [https://github.com/Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill)
* **Version:** 2.5.1
* **Installation Locations:**
  * `.agents/skills/design-taste-frontend/`
  * `.agents/skills/taste-skill/`
* **Contents:**
  * `SKILL.md` (Complete design directives, 9 house rules, layout constraints)
  * `references/` (`backgrounds.md`, `cards.md`, `copy-voice.md`, `layout-v4.md`, `moments.md`, `motion.md`, `perf.md`, `photos.md`, `system.md`, etc.)
  * `scripts/` (`consistency.mjs`, `copy-lint.mjs`, `effects.mjs`, `gate.mjs`, `perf.mjs`, `photos.mjs`, `shoot.mjs`)
  * `assets/` (`starter.html`, `system.css`, `system.js`, component templates)
* **Antigravity Status:** Active and available immediately for UI design and validation.

### 7. Awesome Design.md (Mercury Banking Reference)
* **Source:** [https://github.com/VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md)
* **Selected Design System:** **Mercury** (`mercury/DESIGN.md`)
* **Placement:** `DESIGN.md` in project root (`C:\Incedo Project\CoreBank\DESIGN.md`).
* **Design Rationale:** Mercury is the definitive standard for modern digital banking and fintech software interfaces. It defines:
  * **Aesthetic Tone:** Private bank engineered as software.
  * **Color Tokens:**
    * Night Canvas: `#171721`
    * Night Raised Surface: `#1e1e2a`
    * Primary Action Pill: `#5266eb` (Indigo)
    * Day Canvas: `#fbfcfd`
    * Day Surface: `#ffffff`
    * Accent Lavender / Tint: `#edecfb` / `#fbfbff`
  * **Typography Tokens:** arcadiaDisplay & arcadia font scales with deliberate lighter weights (360–480) for precision financial data presentation.
  * **Component Patterns:** Softly rounded cards, tabular numerals for currency figures, and uncluttered data density.

---

## 3. Maintenance & Environment Notes

1. **Git Tracking:** Workspace skills (`.agents/skills/`), plugins (`.agents/plugins/`), workflows (`.agent/workflows/`), rules (`PROJECT_RULES.md`), and `DESIGN.md` are staged to be tracked in Git. Transient build outputs, OS metadata, and `.playwright/` cache are ignored via `.gitignore`.
2. **Reload / Restart:** To register newly added workspace MCP servers and plugins inside the Antigravity IDE UI panels, execute a window reload (`Developer: Reload Window` in Antigravity) or restart the IDE workspace session.

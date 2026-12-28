---
title: "Toolkit: Settled assets across compute, models, data, and learning"
description: Track personal AI assets and runtime infrastructure by production factor (compute/models/data/learning), status, and sovereignty rating.
stage: give
kind: tool
status: testing
cost: Open-source first / as needed
tested_on: Local + cloud hybrid
---

# Toolkit: Settled assets across compute, models, data, and learning

This section tracks the **settled layer** of a personal AI production system—tools and practices proven on real tasks and worth keeping as long-term assets.

To prevent tool sprawl and single-vendor lock-in, every entry carries three tags:

- **Factor**: **`Compute`** / **`Models`** / **`Data`** / **`Learning`** (showing which production factor the tool belongs to, matching [Feed](./information.md) and [Prompts](./handbook.mdx)).
- **Status**:
  - **`Active`**: Battle-tested on real tasks and relied on in daily production.
  - **`Experimental`**: Under evaluation on small tasks; dropped promptly if it fails or gets replaced.
- **Sovereignty & portability rating**:
  - **`High`**: Open-source, plain text (Markdown, JSON, `.jsonl`), or local databases (SQLite, DuckDB). Fully portable.
  - **`Medium`**: Standard APIs or partial export; migration takes some adaptation.
  - **`Low`**: Strong platform lock-in (closed cloud SaaS). **Requires a local cold-backup workflow** before holding anything important.

## 1. Learning and human–AI interaction hub

Turns goals, judgments, and acceptance rubrics into low-friction AI instructions while keeping human approval gates clear.

| Tool & Role | Factor | Status | Sovereignty | Use case & backup / fallback |
| :--- | :--- | :--- | :--- | :--- |
| Prompt / Skill library (plain-text instructions & `SKILL.md`) | Learning | Active | High | Codifies recurring workflows, guardrails, and checklists for reuse across any model; versioned in local Markdown + Git |
| Voice input / WeChat IME | Learning | Active | Medium | Fast dictation on desktop and mobile; outputs stay plain text, so swapping to OS dictation or another IME costs almost nothing |
| Audio transcription / screenshot capture | Learning | Active | High–Medium | Turns meetings, voice notes, and screen context into AI-readable input; keep raw files locally and swap transcription engines anytime |
| Task board (centralized dispatch) | Learning | Active | High–Medium | Tracks open tasks, status, and acceptance criteria instead of burying them in chat threads; keep task specs in exportable text |
| Workbench (deliverable staging) | Learning | Active | High–Medium | Stores finished drafts and reports separately from raw chats; deliverables land as Markdown, HTML, or static files |
| Notifications & human-approval hooks (Webhook / IM Bot) | Learning | Experimental | Medium | Sends completion alerts and pauses before the three irreversible boundaries (**security, money, external speech**); decoupled via generic webhooks |

## 2. Model invocation and execution layer

Models come and go; craft compounds. Your entry points and execution tools keep working when the underlying model changes. For flowing model benchmarks and routing, see [Feed](./information.md).

| Tool & Role | Factor | Status | Sovereignty | Use case & backup / fallback |
| :--- | :--- | :--- | :--- | :--- |
| Gateway & routing layer (`magpie`) | Models | Active | High | Centralizes multi-vendor APIs, subscriptions, and fallback rules so upper-layer tools stay vendor-agnostic; plain-text config |
| Agent harness & CLI runners (e.g., `DeepSeek harness`, agent CLIs) | Models | Experimental | Medium–High | Executes multi-step edits and tool calls; keep rules and acceptance criteria outside the client in `agent.md` / `SKILL.md` |
| Automated verification & build checks | Models | Active | High | Catches "looks right, actually broken" outputs before shipping via standard scripts and repo configs |
| Execution utilities (Bash, Git CLI, Playwright, web extraction / browser automation such as `egolite`) | Models | Active | High | Deterministic file ops, version control, web extraction, and live browser verification via open-source CLIs |
| Consumer Agent desktop / mobile apps | Models | Experimental | Low–Medium | Handy for light Q&A and quick checks; avoid trapping critical records or long workflows inside private app history |

## 3. Data and independent storage

**Hard rule**: Even when a cloud SaaS feels great for collaboration, never leave your only copy inside one vendor's server. For flowing external feeds and signals, see [Feed](./information.md).

| Tool & Role | Factor | Status | Sovereignty | Use case & backup / fallback |
| :--- | :--- | :--- | :--- | :--- |
| Collaborative storage: Feishu (Lark) | Data | Active | Low–Medium | Team collaboration and daily presentation; **dual-track backup**: export/sync finalized docs regularly as plain-text Markdown into private Git |
| Local plain-text knowledge & memory (`agent.md`, `.jsonl` traces, team notes) | Data | Active | High | Stores acceptance rubrics, decisions, and task traces in plain text readable by any editor, search tool, or agent |
| Local structured stores (SQLite / DuckDB) | Data | Active | High | Lightweight storage for logs, metrics, and structured queries; single-file backup with zero database ops overhead |
| Private Git repos / snapshots | Data | Active | High | Version history and off-machine cold backup for all text assets, scripts, and configs |
| Vault (secrets management) | Data | Active | High–Medium | Keeps API keys, tokens, and credentials isolated from chats and repositories |

## 4. Compute and runtime baseline

The stable local and cloud base that hosts running jobs. For flowing accounts, quotas, and promo pools, see [Feed](./information.md).

| Tool & Role | Factor | Status | Sovereignty | Use case & backup / fallback |
| :--- | :--- | :--- | :--- | :--- |
| 24/7 cloud host / VPS & domains | Compute | Active | Medium–High | Hosts background jobs, webhook receivers, and web endpoints; keep setup scripted so switching hosts stays cheap |
| Local workstation, networking & backup power | Compute | Active | High | Guarantees local development, offline data access, and basic power/network resilience |
| Scheduling & spend circuit breakers (Cron / queues, quota monitors) | Compute | Active | High | Runs scheduled jobs and stops runaway spend automatically using standard OS commands and local configs |
| `[TBD: Next experimental tool]` | `[Compute / Models / Data / Learning]` | Experimental | `[TBD]` | Add via: discover → test on a small task → promote to Active or drop |

## 5. Promotion checklist

Before promoting any tool from **Experimental** to **Active**, check three questions:

1. **Is ownership clear and portable?** Which factor (`Compute`, `Models`, `Data`, `Learning`) does it serve? If Sovereignty is `Low`, is the local cold backup already in place?
2. **Did it actually save effort?** Did it cut manual work on 1–2 real tasks, or just create another toy to maintain?
3. **What replaces it if it shuts down?** Is a fallback already recorded in [Feed](./information.md)?

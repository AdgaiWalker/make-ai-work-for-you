---
title: "Feed: Flowing supply of compute, models, and data"
description: Covers the flowing layer of compute, models, and data—forming a closed loop with Prompts (learning) and Toolkit (settled assets).
stage: give
kind: material
status: testing
cost: As needed
tested_on: Multi-model routing
---

# Feed: Flowing supply of compute, models, and data

This section holds the **flowing layer** of three factors: **compute, models, and data**. Together with [Prompts](./handbook.mdx) (**learning**) and [Toolkit](./tools.md) (**settled assets across all four factors**), it forms a complete personal AI production loop.

Its job is not bookmark hoarding—it is **multi-source supply and cheap substitutability**. When one vendor raises prices, degrades quality, throttles requests, or restricts access, you should be able to switch without losing your workflow.

> Note: This page publishes only public-safe structure, policies, and sanitized examples. Private accounts, keys, internal addresses, and unverified links stay marked `[TBD]` instead of being fabricated.

## 1. Compute (accounts, quotas, and access pools)

Compute access and accounts must stay **isolated and capped** so no single landlord or runaway script can disrupt your work:

| Resource / Channel | Factor | Core value (gap or cost solved) | Access & risk notes | Update cadence | Fallback / Alternative |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Owner baseline accounts (dedicated email, GitHub, capped wallet) | Compute | Separates core digital identity from casual or experimental accounts | Enforce 2FA; use spending-capped cards or wallets to prevent runaway bills | Periodic audit | Backup email & offline recovery codes |
| Isolated bot identity (separate bot ID & intake mailbox pattern) | Compute | Gives automated bots least-privilege access so a compromised workflow can be cut off cleanly | **Never** hand over master passwords or broad owner tokens | Periodic audit | Manual approval / scoped read-only tokens |
| Mixed API + subscription pool | Compute | Smooths cost: subscriptions cover steady daily load; pay-as-you-go APIs absorb bursts | Set hard monthly spend caps and balance alerts; revoke stale keys | Monthly | Local compute or free-tier quotas |
| Free quotas & promo credits | Compute | Zero-cost sandbox for testing new models and experimental workflows | **Non-sensitive test data only**; terms change without notice, so never depend on them for production | Opportunistic | Paid primary pool or local open models |

## 2. Models (evaluation and tiered routing)

You do not need the most expensive model for every task. Tiered routing balances cost, speed, and reliability:

- **Primary workhorse**: Fast and dependable for daily drafting, coding, debugging, and structured edits.
- **Lightweight / batch tier**: Cheap models for triage, summaries, quick lookups, and formatting.
- **High-stakes arbiter**: Called only for irreversible security/data decisions, architecture reviews, or deadlocked bugs.
- **Unified gateway layer**: Put a local API gateway and routing layer (such as `magpie`) in front of vendor APIs and subscriptions so quotas, time-based rules, and fallbacks live in one place rather than inside every tool.

| Resource / Channel | Factor | Core value (gap or cost solved) | Access & risk notes | Update cadence | Fallback / Alternative |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Local API gateway & routing (`magpie`) | Models | Decouples tools from specific model vendors; manages multiple subscriptions, API quotas, and fallback chains | Run locally with secret hygiene; never commit real API keys to public repos | Ongoing | Direct vendor APIs / OpenAI-compatible backup relays |
| Primary model pool (multi-vendor mix such as Gemini / DeepSeek) | Models | Covers daily writing, coding, and long-context work without single-vendor fragility | Watch rate limits, context pricing, and privacy terms; keep sensitive data off third-party clouds where needed | Monthly | Peer open-weight or competing frontier models |
| Lightweight batch tier | Models | Handles triage, summaries, formatting, and quick lookups to save primary quota | Verify factual claims against primary sources before acting | Monthly | Low-cost peer APIs or small local models |
| High-stakes arbiter model | Models | Independent review before irreversible changes or complex architecture calls | Throttle strictly—never spend on routine chores; supply an explicit checklist | On demand | Human review + cross-model fact checking |
| `[TBD: Personal regression eval set]` | Models | Tests models against your real recurring tasks instead of public leaderboards | Re-run the same sanitized task set whenever switching models | Quarterly | Public blind benchmarks (initial screening only) |

## 3. Data (curated signals and primary sources)

A source earns a slot here only if it **changes your compute cost, model routing, or unlocks a reproducible workflow**. Hype posts and unverifiable demos stay out.

| Resource / Channel | Factor | Core value (gap or cost solved) | Access & risk notes | Update cadence | Fallback / Alternative |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Official vendor changelogs & pricing pages | Data | Early warning on deprecations, price shifts, quota changes, and capability updates | Trust primary announcements over second-hand commentary | Weekly | Official RSS / email alerts |
| Independent creators & open streams (e.g., `stream-river/v1` feeds) | Data | Evidence-backed workflows and real failure notes | Verify against original sources and respect attribution | As published | Public GitHub release notes |
| `[TBD: Recurring source & dataset list]` | Data | Tracks model capability shifts, new open tools, and lower-cost compute | Prune any channel that triggers zero actions in 30 days | Monthly cleanup | `[TBD]` |

## 4. Learning and promotion flow (Feed → Toolkit)

Every entry moves through one clean loop across all four factors:

1. **Feed (discover compute / models / data)**: Log factor, core value, risk notes, and fallback options.
2. **[Prompts](./handbook.mdx) (learning)**: Frame the goal and acceptance rubric, then run 1–2 small real tasks.
3. **[Toolkit](./tools.md) (settle or drop)**: Promote proven items into their matching factor (`Compute` / `Models` / `Data` / `Learning`) as **Active**; drop or archive everything else.

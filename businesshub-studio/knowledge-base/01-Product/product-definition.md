---
title: BusinessHub Studio product definition
description: Owner's statement of what BusinessHub Studio is, its purpose, form and functions. He (Project Owner), 2026-12-10, v1.
---
## BusinessHub Studio: product definition (owner statement v1, 2026-12-10)

## 1. What the product is

BusinessHub Studio is an e-commerce operations workspace for a merchant team. One product record drives everything downstream: product data, detail pages and storefront pages, channel listings, short video, and the operating work after launch (live streams, ads, competitors, trends). AI does the repetitive production work; a team member with the right role accepts it before it goes out.

## 2. Core purpose

- Shorten the path from a new product to selling on every channel by generating pages, listings, copy and video from one record.
- Keep people in control: AI output is a suggestion until a permitted member accepts it; roles, budgets and an audit trail apply.
- Give the operator one place to watch performance and act on it.

## 3. Final presentation form

- A web app (React) with a Node server, started with one click on Windows (start-businesshub.cmd) or macOS (start-businesshub.command), or run as a multi-tenant team service on SQLite or PostgreSQL.
- Local-first: the workspace keeps working in the browser and syncs to the team server.
- Chinese (zh-CN) interface first.
- Outputs: exported storefront and detail pages, listings pushed to sales channels, video files, and reports; Douyin operations also through a command-line tool.

## 4. Core function list (status at main 5aec9807)

| Function | Status |
| --- | --- |
| Product catalog and SKUs | in code |
| Detail pages and storefront builder with preview and export | in code; preview and export differ (known issue) |
| Workflows, task board, scheduled automations | in code |
| Team cloud: tenants, members, roles, sync, backup and restore, audit | in code; permission gaps known |
| AI copy generation with per-generation model choice, budgets, accept step | in code on A1 r2 (draft PRs) |
| Listing publishing | Shopify connector in code, incomplete (OAuth callback missing); other channels not yet |
| UI/UX-skill full-site generation | not yet confirmed in code |
| Mall campaign registration | not yet |
| Batch short video | team pipeline exists outside the app (gflow + ffmpeg, first TVC 2026-12-10); not in the app |
| Live-stream monitoring | not yet |
| Ad placement | not yet |
| Competitor analysis | not yet |
| Short-video analysis | not yet |
| Douyin CLI operations | not yet |
| Trending product and supply-chain search | not yet |

Source: He's read-through of main 5aec9807 (2026-12-01) and the A1 r2 retrospective. Not yet means not found in that read-through; the final W1-RETRO capability inventory (running 2026-12-10) confirms or corrects every row, and this table is updated from it.

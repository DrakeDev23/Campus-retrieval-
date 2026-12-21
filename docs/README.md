# Campus Retrieval System — Documentation Index & Architecture Guide

Welcome to the central documentation hub for the **Campus Lost-and-Found Retrieval System (ItemFinder)**. 

This repository documents the end-to-end technical architecture, system design, security posture, and product management requirements for the platform.

---

## 1. Documentation Index

The table below outlines each document, its role, and the target audience (Developers, UI/UX, QA, and AI Agents):

| Document | Primary Focus & Summary | Key Stakeholders |
|---|---|---|
| [**`product-manager-specification.md`**](./product-manager-specification.md) | **Product Strategy, User Personas, Cross-Functional Execution & Sprint Tasks**<br/>Defines workflows specifically for **Students** and **Teachers/Faculty**, UI/UX collaboration guidelines, developer backlog (DEV-101 to DEV-108), and QA gates. | Product Managers, Developers, UI/UX, QA, AI Agents |
| [**`ui-ux-design-system.md`**](./ui-ux-design-system.md) | **Design Tokens, Component Specs & Screen Polish (MVP)**<br/>WCAG 2.1 AA Tailwind-ready tokens, shared component contracts, student/admin journey specs, PII Privacy Shield, pickup reference card, and Phase 2 concept boundary. | UI/UX, Frontend Engineers, QA, AI Agents |
| [**`system-architecture.md`**](./system-architecture.md) | **High-Level System Topology & Infrastructure**<br/>Covers the layered client-server architecture (ReactJS + FastAPI + PostgreSQL Neon + Supabase Storage + Clerk + Resend). | Architects, Backend Engineers |
| [**`api-design.md`**](./api-design.md) | **RESTful API Contracts & Endpoints**<br/>Detailed specification of all endpoints, request/response models, multipart photo uploads, and BOLA/IDOR protection. | Frontend & Backend Engineers |
| [**`database-design.md`**](./database-design.md) | **Database Schema & Relational Models**<br/>3NF schema specifications, dual-parent photo constraints, indexes, soft-deletes, and transaction boundaries. | Database Engineers, Backend |
| [**`module-design.md`**](./module-design.md) | **Modular Decomposition & Domain Boundaries**<br/>Component-level separation of authentication, reporting, item catalog, claim verification, and notifications. | Full-Stack Engineers |
| [**`security-design.md`**](./security-design.md) | **Security, RBAC, and Compliance Controls**<br/>Clerk JWT validation, RBAC matrices, magic-byte photo validation, and internal staff note isolation. | Security Reviewers, Backend, QA |
| [**`implementation-plan.md`**](./implementation-plan.md) | **16-Phase Technical Delivery Roadmap**<br/>Dependency-driven engineering roadmap ordering persistence, storage foundation, reporting, and claims. | Engineering Leads, Devs |
| [**`archive/frontend-history/`**](./archive/frontend-history/README.md) | **Archived prototype notes** (not current). | Nobody; history only |
| [**`documentation-review.md`**](./documentation-review.md) | **Technical Documentation Audit & Remediation Log**<br/>Formal audit log resolving historical architecture ambiguities and alignment decisions. | Engineering Leads, Auditors |

---

## 2. Quick Orientation for AI Agents and Developers

If you are an incoming AI agent or software engineer tasked with building or improving features:

1. **Understand User Needs:** Read [`product-manager-specification.md`](./product-manager-specification.md) first to understand how students, teachers, and security officers interact with the platform.
2. **Review Backend Contracts:** Refer to [`api-design.md`](./api-design.md) for data contracts before modifying services in `frontend/src/api/services/`.
3. **Inspect Database Entities:** Check [`database-design.md`](./database-design.md) for foreign keys, constraints, and claim stage definitions.
4. **Current Frontend Status:** The frontend single-page application is located in `frontend/` (built with React 18, Vite, TanStack Query, and Tailwind CSS).

---

## 3. Documentation status

- **Release and operations:** [`release-runbook.md`](./release-runbook.md): environment and secrets, Supabase Storage setup, release gates, backup/restore, staging and production steps, smoke checklist.
- **Authoritative for the MVP contract:** `api-design.md` (including §17), `database-design.md`, `security-design.md` (including §20). Where `product-manager-specification.md` and these differ, these win; PM spec §11 lists the differences task by task.
- **Describes the original design intent:** `system-architecture.md`, `module-design.md`, `implementation-plan.md`. They are consistent with the code at module level but were not re-verified line by line.
- **Historical:** `documentation-review.md` (design review before implementation) and `archive/frontend-history/`.
- **Built in Phase 2:** PIN handover verification (`api-design.md` §19, `security-design.md` §12.6).
- **Phase 2 (not built):** faculty role, department routing, proxy pickup, automated QR redemption, receipts, notification inbox, message attachments, read receipts and unread badges, separate floor/room fields.

---

*Maintained by the Campus Retrieval Product & Engineering Team.*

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
| [**`system-architecture.md`**](./system-architecture.md) | **High-Level System Topology & Infrastructure**<br/>Covers the layered client-server architecture (ReactJS + FastAPI + PostgreSQL Neon + AWS S3 + Clerk + Resend). | Architects, Backend Engineers |
| [**`api-design.md`**](./api-design.md) | **RESTful API Contracts & Endpoints**<br/>Detailed specification of all endpoints, request/response models, multipart photo uploads, and BOLA/IDOR protection. | Frontend & Backend Engineers |
| [**`database-design.md`**](./database-design.md) | **Database Schema & Relational Models**<br/>3NF schema specifications, dual-parent photo constraints, indexes, soft-deletes, and transaction boundaries. | Database Engineers, Backend |
| [**`module-design.md`**](./module-design.md) | **Modular Decomposition & Domain Boundaries**<br/>Component-level separation of authentication, reporting, item catalog, claim verification, and notifications. | Full-Stack Engineers |
| [**`security-design.md`**](./security-design.md) | **Security, RBAC, and Compliance Controls**<br/>Clerk JWT validation, RBAC matrices, magic-byte photo validation, and internal staff note isolation. | Security Reviewers, Backend, QA |
| [**`implementation-plan.md`**](./implementation-plan.md) | **16-Phase Technical Delivery Roadmap**<br/>Dependency-driven engineering roadmap ordering persistence, storage foundation, reporting, and claims. | Engineering Leads, Devs |
| [**`documentation-review.md`**](./documentation-review.md) | **Technical Documentation Audit & Remediation Log**<br/>Formal audit log resolving historical architecture ambiguities and alignment decisions. | Engineering Leads, Auditors |

---

## 2. Quick Orientation for AI Agents and Developers

If you are an incoming AI agent or software engineer tasked with building or improving features:

1. **Understand User Needs:** Read [`product-manager-specification.md`](./product-manager-specification.md) first to understand how students, teachers, and security officers interact with the platform.
2. **Review Backend Contracts:** Refer to [`api-design.md`](./api-design.md) for data contracts before modifying services in `frontend/src/services/`.
3. **Inspect Database Entities:** Check [`database-design.md`](./database-design.md) for foreign keys, constraints, and claim stage definitions.
4. **Current Frontend Status:** The frontend single-page application is located in `frontend/` (built with React 18, Vite, TanStack Query, and Tailwind CSS).

---

*Maintained by the Campus Retrieval Product & Engineering Team.*

# LOVABLE CLONE — ARCHITECTURE DOCUMENT

> **Version:** 1.0.0
> **Stack:** Node.js · Express · Socket.io · SQLite · Claude AI
> **Author:** Generated with Claude Code

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [System Overview Diagram](#2-system-overview-diagram)
3. [Technology Decisions](#3-technology-decisions)
4. [Layer Architecture](#4-layer-architecture)
   - 4.1 [Client Layer (SPA)](#41-client-layer-spa)
   - 4.2 [API Gateway Layer](#42-api-gateway-layer)
   - 4.3 [Service Layer](#43-service-layer)
   - 4.4 [Data Layer](#44-data-layer)
   - 4.5 [External Services](#45-external-services)
5. [Data Flow Diagrams](#5-data-flow-diagrams)
   - 5.1 [Authentication Flow](#51-authentication-flow)
   - 5.2 [AI Code Generation Flow](#52-ai-code-generation-flow)
   - 5.3 [WebSocket Streaming Flow](#53-websocket-streaming-flow)
6. [Database Schema](#6-database-schema)
7. [API Reference](#7-api-reference)
8. [Security Architecture](#8-security-architecture)
9. [File System Design](#9-file-system-design)
10. [Frontend Architecture](#10-frontend-architecture)
11. [Deployment Guide](#11-deployment-guide)
12. [Scalability Roadmap](#12-scalability-roadmap)

---

## 1. Executive Summary

**Lovable Clone** is a production-ready, AI-powered web application builder. Users describe what they want to create in natural language, and the system uses Claude (Anthropic's AI) to generate complete, runnable web applications in real time.

### Core User Journey

```
User types:  "Build me a kanban board with drag-and-drop"
                           │
                           ▼
          AI generates:  index.html + styles.css + script.js
                           │
                           ▼
          User sees:    Live preview of the working kanban board
                           │
                           ▼
          User says:    "Add a dark mode toggle"
                           │
                           ▼
          AI updates:   styles.css + script.js  ← streamed live
```

### Key Capabilities

| Capability              | Implementation                              |
|------------------------|---------------------------------------------|
| Natural language → code | Claude claude-opus-4-6 via Anthropic SDK        |
| Real-time streaming     | Socket.io bidirectional WebSocket           |
| Live preview            | Blob URL iframe (no server needed)          |
| File management         | Hybrid: SQLite metadata + FS content        |
| Authentication          | Stateless JWT (7-day expiry)                |
| Rate limiting           | Per-route, per-user express-rate-limit      |
| Export                  | ZIP archive via archiver                    |

---

## 2. System Overview Diagram

```
╔═══════════════════════════════════════════════════════════════════════════╗
║                        LOVABLE CLONE — SYSTEM OVERVIEW                    ║
╚═══════════════════════════════════════════════════════════════════════════╝

  BROWSER
  ┌─────────────────────────────────────────────────────────────────────┐
  │                     Single Page Application                          │
  │                                                                      │
  │  ┌─────────────┐  ┌──────────────┐  ┌─────────────┐  ┌──────────┐ │
  │  │  Chat UI    │  │ Code Editor  │  │  File Tree  │  │ Preview  │ │
  │  │  chat.js    │  │  editor.js   │  │ filetree.js │  │ (iframe) │ │
  │  └──────┬──────┘  └──────┬───────┘  └──────┬──────┘  └────┬─────┘ │
  │         └────────────────┴──────────────────┴───────────────┘       │
  │                                   │                                  │
  │  ┌──────────────────────────────────────────────────────────────┐   │
  │  │                    app.js  +  api.js                          │   │
  │  │         (Router · State · API Client · Toast UI)              │   │
  │  └──────────────────────────────────────────────────────────────┘   │
  └────────────────────────────┬────────────────────────────────────────┘
                               │
            ┌──────────────────┴─────────────────────┐
            │  HTTP/REST (fetch)    WebSocket (ws://)  │
            └──────────────────┬──────────────────────┘
                               │
  SERVER (Node.js + Express)   │
  ┌────────────────────────────▼────────────────────────────────────────┐
  │                         API GATEWAY                                  │
  │                                                                      │
  │  helmet  │  cors  │  morgan  │  globalLimiter  │  express.json()    │
  │                                                                      │
  │  ┌──────────────┐  ┌──────────────┐  ┌──────────┐  ┌────────────┐ │
  │  │ /api/auth    │  │ /api/projects│  │ /api/ai  │  │ /api/files │ │
  │  │ auth.routes  │  │ proj.routes  │  │ ai.routes│  │ file.routes│ │
  │  └──────┬───────┘  └──────┬───────┘  └────┬─────┘  └─────┬──────┘ │
  │         │                 │                │               │         │
  │  ┌──────▼─────────────────▼────────────────▼───────────────▼──────┐ │
  │  │                     SERVICE LAYER                                │ │
  │  │                                                                  │ │
  │  │  ┌────────────┐  ┌─────────────┐  ┌──────────┐  ┌───────────┐ │ │
  │  │  │AuthService │  │ProjectService│  │AIService │  │FileService│ │ │
  │  │  │            │  │             │  │ (Claude) │  │           │ │ │
  │  │  └─────┬──────┘  └──────┬──────┘  └────┬─────┘  └─────┬─────┘ │ │
  │  │        │                │               │               │        │ │
  │  │  ┌─────▼────────────────▼───────────────▼───────────────▼────┐ │ │
  │  │  │              WebSocket Service (Socket.io)                  │ │ │
  │  │  │        Real-time AI response streaming to browser           │ │ │
  │  │  └────────────────────────────────────────────────────────────┘ │ │
  │  └──────────────────────────────────────────────────────────────────┘ │
  └─────────────────────────────────────────────────────────────────────┘
                               │
            ┌──────────────────┴────────────────────┐
            │                                        │
  ┌─────────▼──────────────┐         ┌──────────────▼──────────────────┐
  │     SQLite Database     │         │         File System              │
  │   (better-sqlite3)      │         │    /data/projects/{id}/          │
  │                         │         │    ├── index.html               │
  │   users                 │         │    ├── styles.css               │
  │   projects              │         │    └── script.js                │
  │   project_files         │         └─────────────────────────────────┘
  │   messages              │
  └─────────────────────────┘
                               │
  ┌────────────────────────────▼────────────────────────────────────────┐
  │                      EXTERNAL SERVICES                               │
  │                                                                      │
  │         Anthropic API (claude-opus-4-6)                                  │
  │         https://api.anthropic.com/v1/messages                       │
  └──────────────────────────────────────────────────────────────────────┘
```

---

## 3. Technology Decisions

Every technology choice was made deliberately. Here's the rationale:

### 3.1 Runtime: Node.js 18+

```
Decision: Node.js (not Deno, Bun, or Python)

Rationale:
  ✅ Largest ecosystem — npm has the packages we need (better-sqlite3,
     socket.io, archiver) with battle-tested maturity
  ✅ Non-blocking I/O is ideal: most of our work is waiting on the
     Anthropic API and disk reads, not CPU
  ✅ Same language as the frontend — shared mental model
  ✅ LTS (18+) guarantees 3 years of security patches

Trade-offs considered:
  ❌ Bun: faster startup, but ecosystem compatibility is still maturing
  ❌ Deno: excellent security model, but better-sqlite3 requires Node.js
  ❌ Python (FastAPI): great for ML workloads, but not needed here
```

### 3.2 Web Framework: Express.js 4

```
Decision: Express (not Fastify, Hono, or Koa)

Rationale:
  ✅ Ubiquitous — every Node.js developer knows it
  ✅ Massive middleware ecosystem (helmet, cors, morgan, multer)
  ✅ Simple mental model: req → middleware chain → res
  ✅ Express 4 is extremely stable (in maintenance mode = no surprises)

Trade-offs:
  ❌ Fastify is 2x faster, but the bottleneck is Claude API latency,
     not Express routing overhead
  ❌ Koa requires async/await throughout — Express handles both
```

### 3.3 Database: SQLite via better-sqlite3

```
Decision: SQLite (not PostgreSQL, MySQL, or MongoDB)

Rationale:
  ✅ Zero infrastructure — no separate DB server to run
  ✅ Perfectly sufficient for < 10,000 concurrent users
  ✅ ACID-compliant with WAL mode for concurrent reads
  ✅ The DB file lives in the repo — trivial dev setup
  ✅ better-sqlite3 is synchronous — no callback hell, no connection pools
  ✅ Easy migration path to PostgreSQL via Knex.js when needed

Performance numbers:
  better-sqlite3 can handle ~100k simple reads/sec on commodity hardware
  Our workload: ~10 reads per user action — SQLite is plenty fast

Trade-offs:
  ❌ No horizontal read replicas (single file)
  ❌ No native JSON operators (we use JSON.stringify/parse manually)
  → Mitigation: Extract to PostgreSQL when > 100k users
```

### 3.4 Real-time: Socket.io 4

```
Decision: Socket.io (not raw WebSockets, SSE, or long polling)

Rationale:
  ✅ Automatic reconnection — critical for streaming AI responses
     (a dropped token mid-stream must not break the experience)
  ✅ Room abstraction — "project:{id}" rooms isolate streams perfectly
  ✅ Fallback to polling for corporate firewalls/proxies
  ✅ Event namespacing keeps protocol clean
  ✅ Built-in acknowledgements and timeout handling

Why not SSE (Server-Sent Events)?
  SSE is one-directional (server → client only). We need bidirectional:
  client must send the prompt, server streams back the response.

Why not raw WebSockets?
  Would need to implement reconnection, rooms, and event routing manually.
  Socket.io gives us all of this in ~20 lines.
```

### 3.5 AI: Anthropic Claude claude-opus-4-6

```
Decision: Claude claude-opus-4-6 (not GPT-4o, Gemini, or open-source)

Rationale:
  ✅ Best-in-class code generation quality for complex applications
  ✅ 200K context window — can read entire codebases
  ✅ Reliable JSON response format (critical for file parsing)
  ✅ Native streaming API with usage token counts
  ✅ Anthropic SDK is well-maintained with TypeScript types

Streaming implementation:
  We use client.messages.stream() which gives us:
  - stream.on('text', callback) — token-by-token chunks
  - stream.finalMessage() — usage stats + complete response
  - Automatic retry on transient errors

Context window strategy:
  - Rolling 20-message history (avoids infinite growth)
  - File tree injection (AI sees current project state)
  - Key file content injection (up to 10 files, 3KB each)
  - Total context budget: ~60K tokens per request
```

### 3.6 Authentication: JWT (Stateless)

```
Decision: JWT (not sessions, OAuth-only, or API keys)

Rationale:
  ✅ Stateless — no session store needed (no Redis dependency)
  ✅ Contains user data in payload — avoids DB lookup on every request
  ✅ Easy to scale horizontally (no shared session state)
  ✅ Standard format — works with any future mobile app

Security design:
  - 7-day expiry (balance between UX and security)
  - HS256 signing algorithm
  - Payload: { userId, email, username, plan }
  - No sensitive data in payload (password hash never leaves DB)
  - Same error for "wrong password" and "user not found" (prevents
    email enumeration attacks)

Trade-offs:
  ❌ Cannot revoke tokens before expiry
  → Mitigation (future): Short-lived tokens (15min) + refresh tokens
    stored in DB
```

---

## 4. Layer Architecture

### 4.1 Client Layer (SPA)

```
public/
├── index.html          Single HTML file — all views are in the DOM
├── css/
│   └── styles.css      Complete design system (tokens, components)
└── js/
    ├── api.js          HTTP client wrapper (fetch + JWT injection)
    ├── filetree.js     File tree rendering and interaction
    ├── editor.js       Code editor + live preview management
    ├── chat.js         WebSocket client + AI response streaming
    └── app.js          Router + state + auth + Toast notifications
```

**Why vanilla JS (not React/Vue)?**

The Lovable Clone itself *generates* React/Vue apps, so using a framework
here would create a confusing dependency. Vanilla JS also means:
- Zero build step — `node server.js` and you're live
- No transpilation — breakpoints work in the actual source
- Smaller bundle — 0 KB of framework overhead
- Educational value — all patterns are explicit and readable

**Module pattern (IIFE):**

```javascript
const Chat = (() => {
  // Private state — not accessible outside the module
  let _socket = null;

  // Public API — only what's needed externally
  return { connect, sendMessage, disconnect };
})();
```

This gives us encapsulation without ES modules (which would require
a bundler or `type="module"` with CORS constraints during dev).

### 4.2 API Gateway Layer

```
Request lifecycle:
                                                          ┌─────────────┐
  Request ──► helmet ──► cors ──► morgan ──► globalLimiter ──► parse body │
                                                          └─────┬───────┘
                                                                │
                                                     ┌──────────▼──────────┐
                                                     │    Route matching    │
                                                     └──────────┬──────────┘
                                                                │
                                                  ┌─────────────▼───────────┐
                                                  │  auth middleware (JWT)   │
                                                  │  + route-level limiter  │
                                                  └─────────────┬───────────┘
                                                                │
                                                       ┌────────▼────────┐
                                                       │   Validator      │
                                                       │ (express-valid.) │
                                                       └────────┬────────┘
                                                                │
                                                       ┌────────▼────────┐
                                                       │   Controller     │
                                                       │   (thin layer)   │
                                                       └────────┬────────┘
                                                                │
                                                       ┌────────▼────────┐
                                                       │    Service       │
                                                       │  (business logic)│
                                                       └────────┬────────┘
                                                                │
                                                   ┌────────────▼──────────┐
                                                   │  errorHandler()        │
                                                   │  (catch-all 4xx/5xx)  │
                                                   └───────────────────────┘
```

### 4.3 Service Layer

Services contain all business logic. Controllers are intentionally thin
(they just parse req, call a service method, and send res).

```
Service             Responsibilities
────────────────────────────────────────────────────────────────────────
AuthService         Register, login, JWT issuance, profile management
ProjectService      CRUD + scaffolding + ZIP export
AIService           Claude API, context building, response parsing
FileService         Read/write/rename/delete files with path sanitisation
WebSocketService    Socket.io init, room management, event broadcasting
```

**Singleton pattern:**

Each service is exported as a singleton instance (`module.exports = new XyzService()`).
This is appropriate because:
- Services hold no per-request state (they're stateless workers)
- Database connection, Anthropic client are created once
- Node.js module cache ensures the same instance is reused

### 4.4 Data Layer

**Hybrid storage design:**

```
                 WHAT goes where?
┌─────────────────────────────────────────────────────────────┐
│ SQLite (metadata)          │ File System (content)           │
│────────────────────────────│─────────────────────────────────│
│ users                      │ /data/projects/{uuid}/          │
│ projects (name, framework) │   ├── index.html               │
│ project_files (path, lang) │   ├── styles.css               │
│ messages (chat history)    │   └── src/App.jsx              │
└─────────────────────────────────────────────────────────────┘
```

**Why this split?**

- File *content* in SQLite would make it a blob store — slow and memory-heavy
- File *content* purely on disk means slow metadata queries
- Split gives us: fast SQL queries for "which files exist?" +
  direct streaming for "give me the content"

**WAL Mode (Write-Ahead Logging):**

```sql
PRAGMA journal_mode = WAL;
```

In WAL mode:
- Readers don't block writers (critical: AI writes messages while
  the client fetches the file tree simultaneously)
- Writers don't block readers
- 64 MB page cache reduces disk I/O

### 4.5 External Services

```
Anthropic API
─────────────
Endpoint:   https://api.anthropic.com/v1/messages
Auth:       X-Api-Key header (ANTHROPIC_API_KEY env var)
Model:      claude-opus-4-6 (configurable via CLAUDE_MODEL)
Max tokens: 8192 per response
Streaming:  Yes — client.messages.stream()

Rate limiting by Anthropic:
  Free tier:    ~5 req/min
  Tier 1:     ~50 req/min
  Our limiter: 20 req/15min per user (conservative buffer)
```

---

## 5. Data Flow Diagrams

### 5.1 Authentication Flow

```
  Browser                    Express                    SQLite
    │                           │                          │
    │  POST /api/auth/register  │                          │
    │  { email, username, pw }  │                          │
    │──────────────────────────►│                          │
    │                           │ 1. Validate inputs        │
    │                           │ 2. Check email uniqueness │
    │                           │───────────────────────────►
    │                           │◄─── { exists: false } ───│
    │                           │ 3. bcrypt.hash(pw, 12)   │
    │                           │ 4. INSERT user            │
    │                           │───────────────────────────►
    │                           │◄─── OK ──────────────────│
    │                           │ 5. jwt.sign({ userId })   │
    │◄──────────────────────────│                          │
    │  201 { user, token }      │                          │
    │                           │                          │
    │  Store token in           │                          │
    │  localStorage             │                          │
    │                           │                          │
    │  GET /api/auth/verify     │                          │
    │  Authorization: Bearer .. │                          │
    │──────────────────────────►│                          │
    │                           │ jwt.verify(token)         │
    │                           │ (no DB call needed)       │
    │◄──────────────────────────│                          │
    │  200 { valid: true }      │                          │
```

### 5.2 AI Code Generation Flow

```
  Browser          Express          AIService         Anthropic         FileService
    │                 │                 │                  │                 │
    │ WS: ai:message  │                 │                  │                 │
    │ { projectId,    │                 │                  │                 │
    │   message }     │                 │                  │                 │
    │────────────────►│                 │                  │                 │
    │                 │ 1. Auth check   │                  │                 │
    │                 │ 2. Save user msg│                  │                 │
    │                 │────────────────►│                  │                 │
    │                 │                 │ 3. Load history  │                 │
    │                 │                 │    (20 messages) │                 │
    │                 │                 │ 4. Build system  │                 │
    │                 │                 │    prompt with   │                 │
    │                 │                 │    file context  │                 │
    │                 │                 │ 5. POST to Claude│                 │
    │                 │                 │─────────────────►│                 │
    │                 │                 │                  │                 │
    │ WS: ai:stream:  │◄────────────────│◄─ stream.on(text)│                 │
    │      start      │  emit chunk     │   token by token │                 │
    │◄────────────────│                 │                  │                 │
    │                 │                 │                  │                 │
    │ WS: ai:stream:  │◄────────────────│◄─ "{"           │                 │
    │      chunk      │                 │◄─ " \"message\""│                 │
    │◄────────────────│                 │◄─ ": \"Here..." │                 │
    │                 │                 │    ... 200 more  │                 │
    │  (user sees AI  │                 │                  │                 │
    │   typing live)  │                 │                  │                 │
    │                 │                 │                  │                 │
    │                 │                 │◄─ finalMessage() │                 │
    │                 │                 │ 6. parseAiResp() │                 │
    │                 │                 │ 7. Apply files   │                 │
    │                 │                 │─────────────────────────────────►  │
    │                 │                 │◄── changedFiles ────────────────── │
    │                 │                 │ 8. Save assistant│                 │
    │                 │                 │    message to DB │                 │
    │ WS: ai:stream:  │◄────────────────│                  │                 │
    │      done       │                 │                  │                 │
    │ { message,      │                 │                  │                 │
    │   filesChanged, │                 │                  │                 │
    │   fileTree }    │                 │                  │                 │
    │◄────────────────│                 │                  │                 │
    │                 │                 │                  │                 │
    │ 9. Re-render    │                 │                  │                 │
    │    file tree    │                 │                  │                 │
    │ 10. Reload open │                 │                  │                 │
    │     tabs        │                 │                  │                 │
    │ 11. Refresh     │                 │                  │                 │
    │     preview     │                 │                  │                 │
```

### 5.3 WebSocket Streaming Flow

```
CLIENT                              SERVER
  │                                    │
  │  WS CONNECT                        │
  │──────────────────────────────────►│
  │                                    │ Socket.io handshake
  │                                    │ (HTTP upgrade → WS)
  │◄──────────────────────────────────│
  │  CONNECTED                         │
  │                                    │
  │  EMIT: join:project                │
  │  { projectId, token: "eyJ..." }    │
  │──────────────────────────────────►│
  │                                    │ jwt.verify(token) ✓
  │                                    │ socket.join("project:{id}")
  │◄──────────────────────────────────│
  │  joined:project                    │
  │                                    │
  │  EMIT: ai:message                  │
  │  { projectId, message: "..." }     │
  │──────────────────────────────────►│
  │                                    │ aiService.sendMessage(...)
  │                                    │   → client.messages.stream(...)
  │◄──────────────────────────────────│
  │  ai:stream:start                   │
  │                                    │
  │◄──────────────────────────────────│  ← Anthropic token 1
  │  ai:stream:chunk { chunk: "{" }    │
  │◄──────────────────────────────────│  ← Anthropic token 2
  │  ai:stream:chunk { chunk: "\n" }   │
  │         ... (200+ chunks) ...      │
  │◄──────────────────────────────────│  ← Anthropic finalMessage()
  │  ai:stream:done                    │  Files written, DB updated
  │  { message, filesChanged }         │
  │                                    │
  │  EMIT: ping (every 30s)            │
  │──────────────────────────────────►│
  │◄──────────────────────────────────│
  │  pong                              │
```

---

## 6. Database Schema

```sql
-- ═══════════════════════════════════════════════════════════════════════
-- ENTITY RELATIONSHIP DIAGRAM
-- ═══════════════════════════════════════════════════════════════════════
--
--  users                projects               messages
--  ─────────────        ─────────────────      ──────────────────
--  id (PK)    ◄────1──┐  id (PK)              id (PK)
--  email           N──┘  user_id (FK)◄────┐   project_id (FK)◄────┐
--  username              name           1─┤   role                │
--  password_hash         description    N──┘   content            │
--  plan                  framework             files_changed      │
--  created_at            status                token_count        │
--  last_login            settings              created_at         │
--                        deploy_url                               │
--                        updated_at   ◄───────────────────────────┘
--                                │
--                     project_files
--                     ───────────────────
--                     id (PK)
--                     project_id (FK)◄──────────────────────────────┘
--                     path (UNIQUE per project)
--                     language
--                     size_bytes
--                     is_directory
--                     updated_at
```

**Design decisions in the schema:**

| Decision | Reasoning |
|---|---|
| UUID v4 primary keys | Avoids sequential ID enumeration attacks; safe to expose in URLs |
| `status` NOT NULL with CHECK | Prevents invalid states; soft-delete preserves data |
| `files_changed` TEXT (JSON) | Flexible array storage without a junction table |
| `settings` TEXT (JSON) | Forward-compatible extensibility without schema migrations |
| Separate `messages` table | Full conversation history enables context window building |
| `token_count` on messages | Usage tracking for billing / rate limiting |

---

## 7. API Reference

```
BASE URL: http://localhost:3000/api

═══════════════════════════════════════════════════════════════════════════
AUTH ENDPOINTS                               Rate: 10 req/15min
═══════════════════════════════════════════════════════════════════════════

POST   /auth/register          Register new account
       Body: { email, username, password }
       Returns: { user, token }

POST   /auth/login             Authenticate and get JWT
       Body: { email, password }
       Returns: { user, token }

GET    /auth/verify            Check if current token is valid
       Headers: Authorization: Bearer <token>
       Returns: { valid: true, user }

GET    /auth/profile           Get user profile
       Returns: { user }

PUT    /auth/profile           Update profile
       Body: { username?, avatarUrl? }

POST   /auth/change-password   Change password
       Body: { currentPassword, newPassword }

═══════════════════════════════════════════════════════════════════════════
PROJECT ENDPOINTS                            Rate: 100 req/15min
═══════════════════════════════════════════════════════════════════════════

GET    /projects               List user's projects
       Returns: { projects: [...] }

POST   /projects               Create project + scaffold files
       Body: { name, description?, framework? }
       Returns: { project }

GET    /projects/:id           Get project by ID
       Returns: { project }

PUT    /projects/:id           Update project metadata
       Body: { name?, description?, settings? }

DELETE /projects/:id           Soft-delete project

GET    /projects/:id/messages  Get conversation history
       Query: ?limit=50&offset=0
       Returns: { messages: [...] }

GET    /projects/:id/export    Download project as ZIP
       Response: application/zip

═══════════════════════════════════════════════════════════════════════════
FILE ENDPOINTS                               Rate: 100 req/15min
═══════════════════════════════════════════════════════════════════════════

GET    /files/:id/tree         Get file tree structure
       Returns: { tree: [{ name, path, type, children? }] }

GET    /files/:id/read         Read file content
       Query: ?path=src/App.jsx
       Returns: { file: { path, content, language, sizeBytes } }

POST   /files/:id/write        Create or overwrite file
       Body: { path, content }

DELETE /files/:id/file         Delete file
       Body: { path }

PUT    /files/:id/rename       Rename/move file
       Body: { oldPath, newPath }

═══════════════════════════════════════════════════════════════════════════
AI ENDPOINTS                                 Rate: 20 req/15min (per user)
═══════════════════════════════════════════════════════════════════════════

POST   /ai/:id/message         Send message (HTTP fallback, no streaming)
       Body: { message }
       Returns: { content, filesChanged, suggestions }
       Note: Prefer WebSocket for real-time streaming

═══════════════════════════════════════════════════════════════════════════
WEBSOCKET EVENTS
═══════════════════════════════════════════════════════════════════════════

Client → Server:
  join:project    { projectId, token }
  leave:project   { projectId }
  ai:message      { projectId, message }
  ping            (keepalive)

Server → Client:
  joined:project  { projectId }
  ai:stream:start { projectId }
  ai:stream:chunk { projectId, chunk }
  ai:stream:done  { projectId, message, filesChanged, fileTree }
  ai:stream:error { projectId, error }
  file:changed    { path, action }
  project:updated { project }
  pong            (keepalive response)
  error           { message }
```

---

## 8. Security Architecture

```
THREAT MODEL & MITIGATIONS
═══════════════════════════════════════════════════════════════════════════

Threat: Path traversal (read /etc/passwd via file API)
──────────────────────────────────────────────────────
Attack:  GET /api/files/proj-id/read?path=../../etc/passwd
Defence: sanitisePath() resolves the path and checks it's still
         within PROJECTS_BASE_DIR. Throws if not.

Code:
  const resolved = path.resolve(projectDir, normalised);
  if (!resolved.startsWith(path.resolve(projectDir))) {
    throw new Error('Path traversal detected');
  }

───────────────────────────────────────────────────────
Threat: Brute-force login
──────────────────────────────────────────────────────
Defence: authLimiter (10 req/15min per IP on /auth/login)
         + bcrypt (300ms hash makes each attempt slow)
         + same error for wrong password and unknown email

───────────────────────────────────────────────────────
Threat: Insecure JWT (none algorithm attack)
──────────────────────────────────────────────────────
Defence: jsonwebtoken explicitly uses HS256 algorithm.
         verify() throws if algorithm is tampered.

───────────────────────────────────────────────────────
Threat: XSS (user content rendered as HTML)
──────────────────────────────────────────────────────
Defence: All user content goes through _escHtml() before
         being set as innerHTML:
           div.appendChild(document.createTextNode(str))
         AI chat uses textContent, not innerHTML.

───────────────────────────────────────────────────────
Threat: CSRF
──────────────────────────────────────────────────────
Defence: JWT in Authorization header (not cookie) means
         browser-initiated cross-origin requests can't
         include the token. No CSRF token needed.

───────────────────────────────────────────────────────
Threat: Resource exhaustion (large file writes)
──────────────────────────────────────────────────────
Defence: MAX_FILE_SIZE_BYTES enforced on write
         MAX_FILES_PER_PROJECT (100) limits disk usage
         express.json({ limit: '10mb' }) caps body size

───────────────────────────────────────────────────────
Threat: AI prompt injection (malicious user bypasses AI safety)
──────────────────────────────────────────────────────
Defence: System prompt clearly defines the AI's role.
         User content is clearly separated as 'user' role.
         Claude's own safety training handles abuse.
         Rate limiting prevents large-scale abuse.

───────────────────────────────────────────────────────
Threat: Unauthorized project access
──────────────────────────────────────────────────────
Defence: Every service method that touches a project
         calls getById(projectId, userId) which enforces
         ownership. 404 if not owner (not 403 — don't
         confirm the project exists to an attacker).

Security Headers (Helmet):
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  X-XSS-Protection: 0 (modern browsers use CSP instead)
  Content-Security-Policy: strict (see app.js)
  Strict-Transport-Security: max-age=15552000 (HTTPS only in prod)
  Referrer-Policy: no-referrer
```

---

## 9. File System Design

```
/data/
├── lovable.db              SQLite database
├── lovable.db-wal          WAL journal (created at runtime)
└── projects/
    ├── {uuid-1}/           Project 1 — HTML template
    │   ├── index.html
    │   ├── styles.css
    │   └── script.js
    ├── {uuid-2}/           Project 2 — React template
    │   ├── index.html
    │   ├── vite.config.js
    │   ├── package.json
    │   └── src/
    │       ├── main.jsx
    │       ├── App.jsx
    │       └── App.css
    └── ...

/logs/
├── combined.log            All log levels (info, debug, warn, error)
└── error.log               Error-only log for alerting
```

**File extension allow-list:**

Only these extensions can be written via the API:
```
.js .ts .jsx .tsx .html .css .json .md .txt
.py .go .rs .vue .svelte .yaml .yml .env.example
```

Executables (`.sh`, `.exe`, `.bin`) are blocked to prevent
stored server-side code execution.

---

## 10. Frontend Architecture

```
                    ┌────────────────────────────────────────────┐
                    │              app.js (Orchestrator)          │
                    │                                             │
                    │  • Client-side routing (view switching)     │
                    │  • Auth state management                    │
                    │  • Dashboard: load/display projects         │
                    │  • Editor: init modules, load history       │
                    │  • Toast notification utility               │
                    └───────┬────────────────────────────────────┘
                            │ coordinates
         ┌──────────────────┼────────────────────────┐
         │                  │                         │
┌────────▼────────┐ ┌───────▼──────┐  ┌─────────────▼──────────┐
│   Chat module   │ │ Editor module│  │  FileTree module        │
│   (chat.js)     │ │ (editor.js)  │  │  (filetree.js)          │
│                 │ │              │  │                          │
│ • Socket.io     │ │ • Open tabs  │  │ • Render tree           │
│ • Send messages │ │ • Code editor│  │ • Handle clicks         │
│ • Stream tokens │ │ • Live prev. │  │ • Track open dirs       │
│ • File chips    │ │ • Save files │  │ • Set active file       │
└────────┬────────┘ └───────┬──────┘  └─────────────┬──────────┘
         │                  │                         │
         └──────────────────┼─────────────────────────┘
                            │ all use
                   ┌────────▼────────┐
                   │   api.js        │
                   │  (HTTP client)  │
                   │                 │
                   │ • fetch wrapper │
                   │ • JWT injection │
                   │ • Error norml.  │
                   └─────────────────┘

State Management (simple & explicit):
─────────────────────────────────────
No Redux/Zustand/Pinia. Each module owns its state:

  App._currentUser       → logged-in user
  App._currentProject    → project being edited
  Chat._socket           → Socket.io instance
  Chat._streaming        → is AI currently responding?
  Editor._openTabs       → array of { path, content, dirty }
  Editor._activeTab      → currently shown file path
  FileTree._openDirs     → Set of expanded directory paths

Data flows DOWN through function parameters, never through globals.
```

---

## 11. Deployment Guide

### 11.1 Local Development

```bash
# 1. Install dependencies
npm install

# 2. Set environment variables
cp .env.example .env
# Edit .env — at minimum set ANTHROPIC_API_KEY

# 3. Start server (with auto-reload)
npm run dev

# Visit http://localhost:3000
```

### 11.2 Production (Docker)

```dockerfile
FROM node:20-alpine
WORKDIR /app

# Copy dependency manifests and install production deps only
COPY package*.json ./
RUN npm ci --production

# Copy source
COPY src/ ./src/
COPY public/ ./public/

# Data directories (mount as volumes in prod)
RUN mkdir -p /app/data/projects /app/logs

# Run as non-root for security
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000
CMD ["node", "src/server.js"]
```

```bash
# Build
docker build -t lovable-clone .

# Run (mount data volume for persistence)
docker run -d \
  -p 3000:3000 \
  -v lovable-data:/app/data \
  -e ANTHROPIC_API_KEY=sk-ant-... \
  -e JWT_SECRET=your-production-secret \
  -e NODE_ENV=production \
  lovable-clone
```

### 11.3 Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | ✅ | — | Claude API key |
| `JWT_SECRET` | ✅ | change-me | Token signing secret (min 32 chars) |
| `PORT` | — | 3000 | HTTP port |
| `NODE_ENV` | — | development | `development` or `production` |
| `CLAUDE_MODEL` | — | claude-opus-4-6 | Claude model ID |
| `DB_PATH` | — | ./data/lovable.db | SQLite file path |
| `PROJECTS_BASE_DIR` | — | ./data/projects | Project files directory |

---

## 12. Scalability Roadmap

```
CURRENT STATE (MVP)
──────────────────
Single Node.js process + SQLite + filesystem
Works well for: 1–1000 concurrent users

SCALE POINT 1: ~5,000 concurrent users
───────────────────────────────────────
Problem: SQLite file locked during heavy write operations
Fix:     Migrate to PostgreSQL (pg driver, same schema)
         Use connection pooling (pg-pool: 10 connections)

Problem: All sessions on one process (Socket.io rooms)
Fix:     socket.io-redis-adapter for multi-process/multi-server
         room sharing

SCALE POINT 2: ~50,000 concurrent users
────────────────────────────────────────
Problem: Claude API calls block Node.js event loop
Fix:     Worker threads for AI service
         Job queue (Bull/BullMQ + Redis) for async processing

Problem: Project files on local disk
Fix:     Move to S3-compatible storage (MinIO, AWS S3)
         Serve files via signed URLs

SCALE POINT 3: ~500,000+ concurrent users
──────────────────────────────────────────
Problem: Monolithic Express app
Fix:     Extract services into microservices:
           - auth-service     (standalone JWT issuer)
           - project-service  (PostgreSQL + Prisma)
           - ai-service       (GPU cluster + queue)
           - file-service     (S3 + CDN)

         API Gateway: nginx or Kong
         Service mesh: consul or Kubernetes services

┌──────────────────────────────────────────────────────────┐
│                   FUTURE FEATURES                         │
│                                                           │
│  • GitHub OAuth login + push to repo                      │
│  • Vercel/Netlify one-click deploy                        │
│  • Multiplayer (multiple users editing one project)       │
│  • Custom domain support                                  │
│  • npm package installation in projects                   │
│  • AI-powered code review and debugging                   │
│  • Template marketplace                                   │
│  • Mobile app (React Native)                              │
└──────────────────────────────────────────────────────────┘
```

---

*Architecture designed and documented by Claude Code*
*Stack: Node.js · Express · Socket.io · SQLite · Claude claude-opus-4-6*

# ⚡ Lovable Clone

> A production-ready, AI-powered web application builder — describe your app in plain English, watch it appear live.

Built with **Node.js**, **Express**, **Socket.io**, and **Claude (claude-opus-4-6)**.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# → Open .env and set ANTHROPIC_API_KEY

# 3. Start the development server
npm run dev

# 4. Open http://localhost:3000
```

---

## Features

| Feature | Description |
|---|---|
| 🤖 **AI Code Generation** | Claude generates complete apps from natural language |
| ⚡ **Real-time Streaming** | See AI responses token-by-token via WebSocket |
| 👁️ **Live Preview** | Instant preview of your generated app |
| 📁 **File Management** | Full file tree with create, edit, rename, delete |
| 💬 **Conversation History** | Iteratively refine your app through dialogue |
| 📦 **ZIP Export** | Download your entire project |
| 🔒 **Auth** | JWT-based register/login |

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the complete system design with diagrams.

## Project Structure

```
lovable-clone/
├── src/
│   ├── config/         Database + constants
│   ├── middleware/      Auth, rate limiting, validation, errors
│   ├── routes/          Express route definitions
│   ├── controllers/     Thin HTTP handlers
│   ├── services/        Business logic (AI, files, projects, auth)
│   ├── utils/           Logger, helpers
│   ├── app.js           Express app factory
│   └── server.js        HTTP server + graceful shutdown
├── public/              Frontend SPA (vanilla JS)
│   ├── index.html
│   ├── css/styles.css
│   └── js/
├── tests/               Jest integration + unit tests
├── scripts/             Maintenance scripts
├── ARCHITECTURE.md      Full architecture documentation
└── .env.example         Environment variable template
```

## API

```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/verify

GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PUT    /api/projects/:id
DELETE /api/projects/:id
GET    /api/projects/:id/messages
GET    /api/projects/:id/export       → ZIP download

GET    /api/files/:id/tree
GET    /api/files/:id/read?path=...
POST   /api/files/:id/write
DELETE /api/files/:id/file
PUT    /api/files/:id/rename

POST   /api/ai/:id/message            → HTTP fallback
WS     ai:message                     → Streaming (preferred)
```

## Development

```bash
npm run dev      # Start with nodemon (auto-reload)
npm test         # Run tests with coverage
npm run db:reset # Reset database (dev only)
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | ✅ | Get from console.anthropic.com |
| `JWT_SECRET` | ✅ | Random string ≥ 32 chars |
| `PORT` | — | Default: 3000 |
| `CLAUDE_MODEL` | — | Default: claude-opus-4-6 |
| `NODE_ENV` | — | `development` / `production` |

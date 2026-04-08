# NestJS Comments System — Load Testing Lab

A realistic high-scale comments system built for learning.
Single viral post → millions of users commenting → everything monitored in Grafana.

## Stack

| Layer        | Technology                    |
| ------------ | ----------------------------- |
| API          | NestJS (Node.js)              |
| ORM          | Prisma                        |
| Database     | PostgreSQL 16                 |
| Monitoring   | Prometheus + Grafana (Docker) |
| Load testing | k6                            |

---

## Prerequisites

- Node.js 18+
- Docker + Docker Compose
- k6 (`brew install k6` / `winget install k6`)

---

## Step 1 — Install dependencies

```bash
npm install
```

---

## Step 2 — Start Postgres + Prometheus + Grafana

```bash
docker-compose up -d
```

This starts:

- **Postgres** on port 5432
- **Prometheus** on port 9090 → http://localhost:9090
- **Grafana** on port 3001 → http://localhost:3001 (admin / admin)

---

## Step 3 — Set up the database

```bash
# Generate Prisma client
npx prisma generate

# Run migrations (creates tables)
npx prisma migrate dev --name init

# Seed: creates 1 viral post + 10,000 users
npx ts-node prisma/seed.ts
```

---

## Step 4 — Start the NestJS server

```bash
npm run start:dev
```

Server runs at http://localhost:1337

Test it manually:

```bash
# Create a comment
curl -X POST http://localhost:1337/posts/1/comments \
  -H "Content-Type: application/json" \
  -d '{"content": "Hello!", "userId": 1}'

# Read comments (cursor pagination)
curl http://localhost:1337/posts/1/comments?limit=20

# Check post stats (denormalized counter)
curl http://localhost:1337/posts/1/stats

# View raw Prometheus metrics
curl http://localhost:1337/metrics
```

---

## Step 5 — Open Grafana

1. Go to http://localhost:3001
2. Login: **admin / admin**
3. The **"Comments System — Load Dashboard"** is pre-loaded automatically
4. You'll see all panels (they'll show data once k6 runs)

---

## Step 6 — Run the load test

```bash
k6 run k6/load-test.js
```

Watch Grafana update in real-time as k6 ramps up:

- **Requests/sec** climbing
- **p95/p99 latency** — are we staying under 1 second?
- **Comments/sec** — how fast is the DB handling writes?
- **Event loop lag** — is Node.js getting overwhelmed?
- **DB query duration** — which queries are slow?

### Scale it up

```bash
# Ramp to 50,000 VUs
k6 run -e MAX_USERS=50000 k6/load-test.js

# Hit a different server
k6 run -e BASE_URL=http://my-server.com k6/load-test.js
```

---

## API Reference

| Method | Endpoint            | Description                       |
| ------ | ------------------- | --------------------------------- |
| GET    | /posts              | List all posts                    |
| GET    | /posts/:id          | Get one post                      |
| GET    | /posts/:id/stats    | Post title + comment count        |
| POST   | /posts/:id/comments | Create a comment                  |
| GET    | /posts/:id/comments | Paginated comments (cursor-based) |
| GET    | /metrics            | Prometheus metrics endpoint       |

### POST /posts/1/comments body

```json
{
  "content": "This is my comment",
  "userId": 42
}
```

### GET /posts/1/comments response

```json
{
  "comments": [
    {
      "id": 9999,
      "content": "Latest comment",
      "createdAt": "2025-01-01T00:00:00.000Z",
      "user": { "id": 1, "username": "user_1" }
    }
  ],
  "nextCursor": 9979,
  "count": 20
}
```

Pass `?cursor=9979` to get the next page.

---

## Key design decisions explained

### 1. Write batching (CommentsService)

When thousands of users post simultaneously, instead of hitting the DB for
each comment individually, we buffer writes for 100ms and flush them in a
single transaction. This turns 500 DB calls into 1.

### 2. Denormalized comment count

`Post.commentCount` is incremented atomically on every insert. This means
"how many comments does this post have?" is O(1) — no `COUNT(*)` needed.

### 3. Cursor-based pagination

`GET /comments?cursor=500` is fast no matter how many comments exist.
`OFFSET`-based pagination (`?page=5000`) degrades as data grows because
Postgres must skip 5000 × pageSize rows each time.

### 4. DB index on (postId, createdAt DESC)

Fetching the latest comments for a post uses this index directly — no full
table scan even with millions of rows.

---

## What to look for in Grafana during load test

| Metric             | Healthy         | Investigate if...      |
| ------------------ | --------------- | ---------------------- |
| p95 latency        | < 500ms         | > 1000ms               |
| Event loop lag     | < 10ms          | > 100ms (Node blocked) |
| DB query p95       | < 50ms          | > 200ms (slow queries) |
| Error rate         | 0%              | > 1%                   |
| Heap used          | Stable          | Constantly growing     |
| Active connections | Tracks VU count | Keeps rising (leak)    |

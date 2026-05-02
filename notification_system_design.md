# Notification System Design

---

## Stage 1 — REST API & Real-Time

### REST Endpoints

```
POST   /api/v1/notifications                              → 201
GET    /api/v1/notifications?userId=&unread=&page=&limit= → 200
PATCH  /api/v1/notifications/:id/read                     → 200
PATCH  /api/v1/notifications/read-all?userId=             → 200
DELETE /api/v1/notifications/:id                          → 204
GET    /api/v1/notifications/count?userId=                → 200
```

**POST body:**
```json
{
  "userId": "uuid",
  "type": "placement | result | event",
  "title": "string",
  "body": "string",
  "metadata": {}
}
```

**GET response:**
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "type": "placement",
        "title": "...",
        "body": "...",
        "isRead": false,
        "createdAt": "ISO8601"
      }
    ],
    "pagination": { "page": 1, "limit": 20, "total": 142 }
  }
}
```

### Real-Time

**WebSocket** (preferred for bidirectional, large user base):

- Client connects: `ws://api/notifications/stream?token=<JWT>`
- Server validates token, registers socket to `userId`
- New notification triggers: server publishes to Redis channel `notif:{userId}`
- All horizontally scaled instances subscribe to Redis, push to connected socket

**SSE** (lighter, read-only alternative):
- `GET /api/v1/notifications/stream` with `Accept: text/event-stream`
- Server keeps connection open, pushes `data: {...}\n\n` on new notification
- Doesn't survive load balancers without sticky sessions

**Pub-Sub flow:**
```
Producer → Redis PUBLISH notif:{userId}
        ← Subscriber (each app instance)
           → WS push to connected clients of that userId
```

---

## Stage 2 — Database & Schema

### DB Choice: PostgreSQL

- Notification records are relational by nature (user FK, typed, timestamped)
- JSONB `metadata` handles per-type arbitrary fields without schema migrations
- Partial indexes allow extremely efficient unread-count queries
- Native `gen_random_uuid()`, `TIMESTAMPTZ`, window functions cover all query patterns
- Table partitioning by `created_at` (range) if volume exceeds hundreds of millions

### Schema

```sql
CREATE TABLE notifications (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL,
  type        VARCHAR(50) NOT NULL,
  title       TEXT        NOT NULL,
  body        TEXT        NOT NULL,
  metadata    JSONB,
  priority    SMALLINT    DEFAULT 0,
  is_read     BOOLEAN     DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notif_user_unread
  ON notifications (user_id, created_at DESC)
  WHERE is_read = FALSE;

CREATE INDEX idx_notif_type_created
  ON notifications (type, created_at DESC);
```

### Queries per Endpoint

```sql
-- GET /notifications?userId=&unread=true
SELECT id, type, title, body, metadata, is_read, created_at
FROM notifications
WHERE user_id = $1
  AND is_read = FALSE
ORDER BY created_at DESC
LIMIT $2 OFFSET $3;

-- POST /notifications
INSERT INTO notifications (user_id, type, title, body, metadata, priority)
VALUES ($1, $2, $3, $4, $5::JSONB, $6)
RETURNING *;

-- PATCH /:id/read
UPDATE notifications
SET is_read = TRUE
WHERE id = $1 AND user_id = $2
RETURNING id, is_read;

-- PATCH /read-all
UPDATE notifications
SET is_read = TRUE
WHERE user_id = $1 AND is_read = FALSE;

-- DELETE /:id
DELETE FROM notifications
WHERE id = $1 AND user_id = $2;

-- GET /count
SELECT COUNT(*) AS unread
FROM notifications
WHERE user_id = $1 AND is_read = FALSE;
```

---

## Stage 3 — Query Analysis & Optimization

### Original Slow Query

```sql
SELECT * FROM notifications WHERE user_id = '...' ORDER BY created_at DESC;
```

**Problems:**
- No index on `user_id` — sequential scan on full table
- `SELECT *` pulls all columns including JSONB blob
- No `LIMIT` — returns entire history

### Fix

```sql
SELECT id, type, title, body, is_read, created_at
FROM notifications
WHERE user_id = $1
ORDER BY created_at DESC
LIMIT 50;
```

```sql
CREATE INDEX idx_notif_user_created
  ON notifications (user_id, created_at DESC);
```

The composite index satisfies both the `WHERE user_id = $1` filter and the `ORDER BY created_at DESC` sort in a single index scan — no separate sort step.

### Why Indexing Every Column Is Wrong

1. **Write amplification** — every `INSERT`/`UPDATE` must update all applicable indexes synchronously
2. **Planner confusion** — with many indexes, the planner may pick a suboptimal one, causing worse plans than a seq scan
3. **Memory pressure** — indexes compete for `shared_buffers` and OS page cache, evicting hot table pages
4. **Index bloat** — dead index entries from updates/deletes accumulate until `VACUUM` runs

### Placement Notifications — Last 7 Days

```sql
SELECT id, user_id, title, body, metadata, created_at
FROM notifications
WHERE type = 'placement'
  AND created_at >= NOW() - INTERVAL '7 days'
ORDER BY created_at DESC;
```

---

## Stage 4 — Reducing Database Load

| Approach | What it solves |
|---|---|
| Redis unread count cache `notif:count:{userId}` | Eliminates repeated `COUNT(*)` on every page load |
| WebSocket push | Replaces polling — no repeated GET requests every N seconds |
| Read replica routing | All SELECTs go to replica; writes stay on primary |
| Cursor-based pagination | Replaces `OFFSET` — no full skip scans at large page numbers |
| Batched mark-read | Single `UPDATE WHERE id = ANY($1)` instead of N individual round trips |

### Tradeoffs

**Cache:** Unread count can drift if invalidation is missed. Acceptable with TTL fallback.

**WebSocket:** Server holds open connections in memory. At 100k concurrent users, memory becomes the bottleneck — requires Redis pub-sub to fan out across instances.

**Read replica:** Replication lag (typically < 1s) means a notification created 200ms ago may not be visible on replica yet. Fine for inbox reads, not for post-creation redirects.

**Cursor pagination:** Cannot jump to arbitrary pages. Clients walk forward only. Suitable for infinite scroll, not numbered pagination UIs.

---

## Stage 5 — Reliable Bulk Notification Delivery

### Problem

Direct synchronous send — if SMTP times out on message 300 of 10,000, the entire batch halts. No retry, no partial recovery, no observability.

### Redesign: Queue-Based

```
API → Enqueue jobs → Queue (Kafka / RabbitMQ)
                         |
                   Consumer pool
                  /      |      \
               Email    Push    SMS
                 |       |       |
              Success / Retry / DLQ
```

**Producer:**
```
function enqueueNotifications(notifications):
  for notification in notifications:
    queue.publish("notif.dispatch", {
      id: uuid(),
      userId: notification.userId,
      channels: notification.channels,
      payload: notification.payload,
      attempt: 0,
      maxAttempts: 3
    })
```

**Consumer:**
```
function startConsumer():
  queue.subscribe("notif.dispatch", async (msg) => {
    results = await Promise.allSettled(
      msg.channels.map(ch => deliver(ch, msg.payload))
    )

    failed = results
      .map((r, i) => ({ result: r, channel: msg.channels[i] }))
      .filter(x => x.result.status === "rejected")
      .map(x => x.channel)

    if failed.length === 0:
      return

    if msg.attempt < msg.maxAttempts:
      queue.publish("notif.dispatch", {
        ...msg,
        channels: failed,
        attempt: msg.attempt + 1
      }, { delay: 2 ** msg.attempt * 1000 })
    else:
      queue.publish("notif.dlq", msg)
  })

function deliver(channel, payload):
  switch channel:
    case "email": return sendEmail(payload)
    case "push":  return sendPush(payload)
    case "sms":   return sendSMS(payload)
```

`Promise.allSettled` ensures email failure does not block push delivery. Only the failing channel is re-queued — not the entire job.

---

## Stage 6 — Priority Inbox (Top 10)

```typescript
type NotificationType = 'placement' | 'result' | 'event';

const typeWeight: Record<NotificationType, number> = {
  placement: 3,
  result: 2,
  event: 1,
};

interface Notification {
  id: string;
  type: NotificationType;
  createdAt: number;
}

interface ScoredNotification extends Notification {
  score: number;
}

function computeScore(n: Notification): number {
  const ageMinutes = Math.floor((Date.now() - n.createdAt) / 60000);
  return typeWeight[n.type] * 1000 - ageMinutes;
}

class MinHeap {
  private data: ScoredNotification[] = [];

  private swap(i: number, j: number): void {
    [this.data[i], this.data[j]] = [this.data[j], this.data[i]];
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (this.data[parent].score <= this.data[i].score) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(i: number): void {
    const n = this.data.length;
    while (true) {
      let min = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < n && this.data[l].score < this.data[min].score) min = l;
      if (r < n && this.data[r].score < this.data[min].score) min = r;
      if (min === i) break;
      this.swap(i, min);
      i = min;
    }
  }

  push(n: ScoredNotification): void {
    this.data.push(n);
    this.bubbleUp(this.data.length - 1);
    if (this.data.length > 10) {
      this.data[0] = this.data.pop()!;
      this.siftDown(0);
    }
  }

  top(): ScoredNotification[] {
    return [...this.data].sort((a, b) => b.score - a.score);
  }

  peek(): number {
    return this.data[0]?.score ?? -Infinity;
  }

  size(): number {
    return this.data.length;
  }
}

export class PriorityInbox {
  private readonly heap = new MinHeap();

  add(n: Notification): void {
    const scored = { ...n, score: computeScore(n) };
    if (this.heap.size() < 10 || scored.score > this.heap.peek()) {
      this.heap.push(scored);
    }
  }

  getTop(): ScoredNotification[] {
    return this.heap.top();
  }
}
```

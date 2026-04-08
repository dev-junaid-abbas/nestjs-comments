// k6/load-test.js
// Simulates millions of users hammering the same post with comments.
//
// Scenarios:
//   - writers:  80% of traffic — POST /posts/1/comments
//   - readers:  20% of traffic — GET  /posts/1/comments (paginated reads)
//
// Run: k6 run k6/load-test.js
// Run with HTML report: k6 run --out json=results.json k6/load-test.js

import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

// ── Custom metrics (visible in k6 output and Grafana Cloud) ─────────────────
const commentsPosted = new Counter("comments_posted");
const commentsFailed = new Counter("comments_failed");
const errorRate = new Rate("error_rate");
const commentDuration = new Trend("comment_post_duration", true);

// ── Test config ──────────────────────────────────────────────────────────────
const BASE_URL = __ENV.BASE_URL || "http://localhost:1337";
const POST_ID = 1; // the one viral post everyone comments on
const MAX_USERS = 10000; // how far to ramp (your laptop can do ~10k VUs)
// on a real server bump to 100_000 or 1_000_000

export const options = {
  scenarios: {
    // 80% writers
    comment_writers: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 500 }, // warm up
        { duration: "1m", target: MAX_USERS * 0.8 }, // ramp to 8000
        { duration: "2m", target: MAX_USERS * 0.8 }, // hold
        { duration: "30s", target: 0 }, // cool down
      ],
      exec: "postComment",
    },

    // 20% readers
    comment_readers: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 100 },
        { duration: "1m", target: MAX_USERS * 0.2 },
        { duration: "2m", target: MAX_USERS * 0.2 },
        { duration: "30s", target: 0 },
      ],
      exec: "readComments",
    },
  },

  // Pass/fail thresholds — k6 exits with code 1 if these are breached
  thresholds: {
    http_req_duration: ["p(95)<1000", "p(99)<2000"], // 95% < 1s
    http_req_failed: ["rate<0.05"], // error rate < 5%
    error_rate: ["rate<0.05"],
    comment_post_duration: ["p(95)<1500"],
  },
};

// ── Scenario: write a comment ────────────────────────────────────────────────
export function postComment() {
  // Pick a random user from the 10k seeded users
  const userId = Math.floor(Math.random() * 10000) + 1;
  const payload = JSON.stringify({
    content: `Comment from VU at ${Date.now()}`,
    userId,
  });

  const start = Date.now();
  const res = http.post(`${BASE_URL}/posts/${POST_ID}/comments`, payload, {
    headers: { "Content-Type": "application/json" },
  });
  commentDuration.add(Date.now() - start);

  const ok = check(res, {
    "comment created (201)": (r) => r.status === 201,
    "has id": (r) => {
      try {
        return JSON.parse(r.body).id !== undefined;
      } catch {
        return false;
      }
    },
  });

  if (ok) {
    commentsPosted.add(1);
    errorRate.add(0);
  } else {
    commentsFailed.add(1);
    errorRate.add(1);
  }

  sleep(0.1); // 100ms between requests per VU = realistic user pacing
}

// ── Scenario: read comments (with cursor pagination) ─────────────────────────
export function readComments() {
  // First page
  const res = http.get(`${BASE_URL}/posts/${POST_ID}/comments?limit=20`);

  check(res, {
    "comments returned (200)": (r) => r.status === 200,
    "has comments array": (r) => {
      try {
        return Array.isArray(JSON.parse(r.body).comments);
      } catch {
        return false;
      }
    },
  });

  // If there's a next cursor, fetch page 2 too (simulates scrolling)
  try {
    const body = JSON.parse(res.body);
    if (body.nextCursor) {
      http.get(
        `${BASE_URL}/posts/${POST_ID}/comments?cursor=${body.nextCursor}&limit=20`,
      );
    }
  } catch (_) {}

  sleep(0.5);
}

// ── Setup: verify server is up before starting ────────────────────────────────
export function setup() {
  const res = http.get(`${BASE_URL}/posts/${POST_ID}/stats`);
  if (res.status !== 200) {
    throw new Error(
      `Server not ready at ${BASE_URL}. Is NestJS running? (npm run start:dev)`,
    );
  }
  console.log(`Server ready. Starting load test against POST_ID=${POST_ID}`);
}

// ── Teardown: print summary ───────────────────────────────────────────────────
export function teardown() {
  const res = http.get(`${BASE_URL}/posts/${POST_ID}/stats`);
  try {
    const stats = JSON.parse(res.body);
    console.log(`\nFinal comment count on post: ${stats.commentCount}`);
  } catch (_) {}
}

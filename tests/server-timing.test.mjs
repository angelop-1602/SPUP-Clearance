import assert from "node:assert/strict";
import { test } from "node:test";
import { serverTiming } from "../src/lib/api/server-timing.ts";

test("server timing exposes only fixed metric names and rounded durations", () => {
  assert.equal(serverTiming(12.34, 98.76, 120), "auth;dur=12.3, db;dur=98.8, total;dur=120.0");
});

test("server timing clamps invalid or negative durations", () => {
  assert.equal(serverTiming(-1, Infinity, NaN), "auth;dur=0.0, db;dur=0.0, total;dur=0.0");
});

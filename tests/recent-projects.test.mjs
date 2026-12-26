import test from "node:test";
import assert from "node:assert/strict";
import { sortRecentProjects } from "../lib/recent-projects.ts";

test("recent projects prioritize year, then creation date, with missing years last", () => {
  const projects = [
    { id: "older-year", year: 2025, created_at: "2026-12-15T12:00:00.000Z" },
    { id: "first", year: 2026, created_at: "2026-12-13T12:00:00.000Z" },
    { id: "no-year", year: null, created_at: "2026-12-16T12:00:00.000Z" },
    { id: "second", year: 2026, created_at: "2026-12-14T12:00:00.000Z" },
  ];

  assert.deepEqual(sortRecentProjects(projects).map((project) => project.id), [
    "second", "first", "older-year", "no-year",
  ]);
  assert.equal(projects[0].id, "older-year");
});

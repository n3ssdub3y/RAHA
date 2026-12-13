import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MENU_SEED } from "./menu-seed.ts";
import type { State } from "./types.ts";

/**
 * Tiny persistence layer: one JSON file. Good enough for a single-restaurant demo and
 * trivially swappable for SQLite / a Sheet later. Set RAHA_DATA_DIR=":memory:" for tests.
 */
function freshState(): State {
  return {
    menu: structuredClone(MENU_SEED),
    orders: [],
    customers: {},
    requests: [],
    log: [],
    outbox: [],
    stockOuts: [],
    nextOrder: 1,
    nextRequest: 1,
  };
}

let state: State | null = null;

function file(): string | null {
  const dir = process.env.RAHA_DATA_DIR ?? join(process.cwd(), ".raha-data");
  return dir === ":memory:" ? null : join(dir, "state.json");
}

export function db(): State {
  if (state) return state;
  const f = file();
  if (f && existsSync(f)) {
    try {
      state = JSON.parse(readFileSync(f, "utf8")) as State;
      return state;
    } catch {
      // corrupt file: start clean rather than crash on a busy night
    }
  }
  state = freshState();
  return state;
}

export function save(): void {
  const f = file();
  if (!f || !state) return;
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(state, null, 2));
}

/** Reset everything (tests, demo replay). */
export function resetStore(): void {
  state = freshState();
  save();
}

import { defineEvalConfig } from "eve/evals";

// These evals drive the REAL agent over the same HTTP channels a customer / Faizan use, then
// assert on the restaurant's STATE (orders, outbox, board), not on wording.
export default defineEvalConfig({ maxConcurrency: 1 }); // they share one restaurant, so run serially

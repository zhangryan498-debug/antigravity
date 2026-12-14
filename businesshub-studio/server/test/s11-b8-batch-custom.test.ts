import { describe, expect, it } from "vitest";

// Contract vectors only: wire these to the custom batch implementation when it exists.
// Index 0 completes before the event; index 1 is next; index 2 is queued.
type Scenario = {
  name: string;
  event: string;
  sent: number[];
  completed: number[];
  state: "completed" | "paused" | "halted";
  preferenceOperationsMax: 1;
  history: "opaque-pointer-only";
  error?: string;
  causes?: string[];
};

const scenarios: Scenario[] = [
  { name: "price edit", event: "Change unit price after item 0; keep revision", sent: [0, 1, 2], completed: [0, 1, 2], state: "completed", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "preset edit", event: "Change presets after item 0; keep revision", sent: [0, 1, 2], completed: [0, 1, 2], state: "completed", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "revision re-pin", event: "Rename after item 0; observe before pin revalidation", sent: [0], completed: [0], state: "paused", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "consent pause", event: "Change recipient after item 0; observe before required consent", sent: [0], completed: [0], state: "paused", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "revoke", event: "Revoke key after item 0", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "delete", event: "Delete key after item 0", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "rotate commit", event: "Commit successful key replacement after item 0", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "recipient key re-entry commit", event: "Change base URL and commit successful re-entered key after item 0", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "failed candidate", event: "Fail key replacement discovery after item 0; preserve original config", sent: [0, 1, 2], completed: [0, 1, 2], state: "completed", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
  { name: "membership removal and edit", event: "Remove member concurrently with non-halting edit after item 0", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only", causes: ["membership removal", "non-halting edit"] },
  { name: "destination denial", event: "Deny destination before item 1 dispatch", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only", error: "OUTBOUND_DESTINATION_DENIED" },
  { name: "oversized input", event: "Reject oversized item 1 before dispatch", sent: [0], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only", error: "PROVIDER_BODY_TOO_LARGE" },
  { name: "ordinary failure", event: "Dispatch item 1 and fail its provider response", sent: [0, 1], completed: [0], state: "halted", preferenceOperationsMax: 1, history: "opaque-pointer-only" },
];

describe("S11-B8 offline contract vectors", () => {
  it("defines unique, internally consistent three-item scenarios", () => {
    expect(new Set(scenarios.map(s => s.name)).size).toBe(scenarios.length);
    for (const s of scenarios) {
      expect(s.completed.every(index => s.sent.includes(index))).toBe(true);
      expect(s.sent.every(index => [0, 1, 2].includes(index))).toBe(true);
      expect(s.preferenceOperationsMax).toBe(1);
      expect(s.history).toBe("opaque-pointer-only");
    }
  });
  it.each(scenarios)("defines the dispatch boundary for $name", scenario => {
    expect(scenario.sent).toEqual([0, 1, 2].slice(0, scenario.sent.length));
    expect(scenario.completed).toEqual(scenario.state === "completed" ? [0, 1, 2] : [0]);
    if (scenario.state === "paused") expect(scenario.sent).toEqual(scenario.completed);
  });
});

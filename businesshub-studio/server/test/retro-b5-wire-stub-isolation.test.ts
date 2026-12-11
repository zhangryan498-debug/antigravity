import { afterAll, beforeAll, expect, it } from "vitest";
import { startWireStub } from "../../scripts/v3-wire-stub.mjs";

type WireStub = Awaited<ReturnType<typeof startWireStub>>;

let reusedStub: WireStub | undefined;
let freshStub: WireStub | undefined;
let configuredStatus: number;
let reusedStatus: number;
let freshStatus: number;

async function postStatus(stub: WireStub, path: string, body: object): Promise<number> {
  const response = await fetch(new URL(path, stub.origin), {
    method: "POST",
    body: JSON.stringify(body),
  });
  await response.text();
  return response.status;
}

beforeAll(async () => {
  reusedStub = await startWireStub();
  const route = "/v1/chat/completions";
  const request = { model: "fixture-model" };

  expect(await postStatus(reusedStub, "/__v3/config", { status: 429 })).toBe(200);
  configuredStatus = await postStatus(reusedStub, route, request);

  // The next case reuses the same fixture without configuring a response.
  reusedStatus = await postStatus(reusedStub, route, request);
  expect([200, 429]).toContain(reusedStatus);
  freshStub = await startWireStub();
  freshStatus = await postStatus(freshStub, route, request);
});

afterAll(async () => {
  await Promise.all([freshStub?.close(), reusedStub?.close()]);
});

it("applies configured responses and starts a fresh wire stub with defaults", () => {
  expect(configuredStatus).toBe(429);
  expect(freshStatus).toBe(200);
});

it.fails("W1-S9-F05: restores defaults before the next case reuses the wire stub", () => {
  expect(reusedStatus).toBe(200);
});

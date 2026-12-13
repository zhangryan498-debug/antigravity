import { expect, it } from "vitest";
import { createDefaultStudioSeed } from "../src/contracts.js";
import { discoverCustomModels, generateCustomOpenAi } from "../src/modules/ai/custom.js";
import { outboundFixture } from "./helpers/outbound-fixture.js";

const config = { configName: "fixture", apiKey: "dummy", presetModels: ["listed"] };
const input = { configRef: "fixture", revision: 1, model: "vendor/freehand" };
const context = { target: { kind: "site", field: "headline" } as const, state: createDefaultStudioSeed() };
const result = { data: [{ id: "listed" }], model: input.model, choices: [{ message: { content: '{"content":"Copy"}' } }] };

it("stops held-host generation and direct discovery before DNS", async () => {
  const held = { ...config, baseUrl: "https://dashscope-intl.aliyuncs.com/api" };
  const fake = outboundFixture();
  const denied = { code: "OUTBOUND_DESTINATION_DENIED", statusCode: 422 };
  await expect(generateCustomOpenAi(held, input, context, fake.client)).rejects.toMatchObject(denied);
  await expect(discoverCustomModels(held, fake.client)).rejects.toMatchObject(denied);
  expect(fake.lookup).toHaveBeenCalledTimes(0);
  expect(fake.calls).toHaveLength(0);
});

it("generates with a freehand ID and discovers models across a burst and 1025 public hosts", async () => {
  const fake = outboundFixture({ chunks: [Buffer.from(JSON.stringify(result))] }, () => 0);
  for (let i = 0; i < 1085; i++) {
    const gateway = { ...config, baseUrl: `https://gateway-${Math.max(0, i - 60)}.example/api` };
    await expect(discoverCustomModels(gateway, fake.client)).resolves.toEqual(["listed"]);
    const generated = await generateCustomOpenAi(gateway, input, context, fake.client);
    expect(generated).toMatchObject({ requestedModel: input.model, returnedModel: input.model, output: { content: "Copy" } });
    expect(JSON.parse(fake.calls[2 * i + 1].body!).model).toBe(input.model);
  }
  expect(fake.calls).toHaveLength(2170);
});

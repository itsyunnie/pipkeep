import { afterEach, expect, it, vi } from "vitest";
import { extractSource } from "../lib/extraction";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("handles a plain-text refusal through the real SDK before parsing the response", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "unit-test-placeholder-not-a-real-key");
  const fetch = vi.fn(async () => new Response(JSON.stringify({
    id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5",
    content: [{ type: "text", text: "I cannot process this source." }],
    stop_reason: "refusal", stop_sequence: null, usage: { input_tokens: 5, output_tokens: 5 },
  }), { headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetch);
  await expect(extractSource({ note: "Synthetic saved note" })).rejects.toMatchObject({ code: "AI_REFUSED", retryable: false });
  expect(fetch).toHaveBeenCalledTimes(1);
});

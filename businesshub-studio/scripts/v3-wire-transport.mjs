import { writeFileSync } from "node:fs";

export function installWireTransport(origin, observationFile) {
  const stub = new URL(origin);
  if (stub.protocol !== "http:" || stub.hostname !== "127.0.0.1" || !stub.port || stub.pathname !== "/" || stub.search || stub.hash || stub.username || stub.password) throw new Error("Explicit loopback stub origin required");
  const nativeFetch = globalThis.fetch;
  const counts = { loopbackAttempts: 0, realHostAttempts: 0, adapterRequests: 0, substituteAttempts: 0 };
  const persist = () => { if (observationFile) writeFileSync(observationFile, JSON.stringify(counts, null, 2)); };
  persist();
  // Independent observer remains active after the stub stops; redirects never leave loopback.
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password) {
      counts.realHostAttempts++; persist(); throw new Error("External egress blocked before network");
    }
    counts.loopbackAttempts++; persist();
    return nativeFetch(input, { ...init, redirect: "error" });
  };
  const fetchImpl = async (input, init) => {
    const url = new URL(String(input));
    const allowed = url.protocol === "https:" && !url.port && !url.search && !url.hash && !url.username && !url.password && (
      url.hostname === "api.openai.com" && url.pathname === "/v1/chat/completions" ||
      url.hostname === "api.anthropic.com" && url.pathname === "/v1/messages" ||
      url.hostname === "generativelanguage.googleapis.com" && /^\/v1beta\/models\/[a-zA-Z0-9._-]+:generateContent$/.test(url.pathname) ||
      ["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com"].includes(url.hostname) && url.pathname === "/compatible-mode/v1/chat/completions");
    counts.adapterRequests++;
    if (!allowed) { counts.substituteAttempts++; persist(); throw new Error("Unexpected provider route blocked"); }
    persist();
    // Only the destination changes; production adapters construct and parse the wire payload.
    return globalThis.fetch(`${stub.origin}${url.pathname}`, init);
  };
  return { fetchImpl, counts, restore: () => { globalThis.fetch = nativeFetch; } };
}

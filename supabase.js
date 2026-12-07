// Minimal Supabase REST client (PostgREST). No dependencies, anon key only.
// Access is limited by the table grants and row-level security policies in the
// database: feedback is insert-only; chat_messages is insert + select.
(function () {
  const TIMEOUT_MS = 10000;
  const HISTORY_LIMIT = 200; // latest rows loaded per contract
  const SUMMARY_LIMIT = 1000; // latest rows scanned for the contract list

  function config() {
    const cfg = window.APP_CONFIG || {};
    const url = (cfg.SUPABASE_URL || "").replace(/\/+$/, "");
    const key = cfg.SUPABASE_ANON_KEY || "";
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key || /YOUR[-_]/.test(key + url)) {
      throw new Error("Supabase is not configured. Copy config.example.js to config.js and fill it in.");
    }
    return { url, key };
  }

  async function request(path, { method = "GET", body, prefer } = {}) {
    const { url, key } = config();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const headers = { apikey: key, "Content-Type": "application/json" };
      if (prefer) headers.Prefer = prefer;
      const res = await fetch(url + "/rest/v1/" + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Supabase request failed with status " + res.status);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- feedback (insert only) ----
  async function insertFeedback({ rating, feedback, name, email }) {
    // Defensive checks; the database enforces the same rules.
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Invalid rating");
    if (typeof feedback !== "string" || !feedback.trim() || feedback.length > 1000) {
      throw new Error("Invalid feedback");
    }
    await request("feedback", {
      method: "POST",
      prefer: "return=minimal",
      body: { rating, feedback, name: name || null, email: email || null },
    });
  }

  // ---- chat_messages ----
  async function insertChatMessage(row) {
    await request("chat_messages", { method: "POST", prefer: "return=minimal", body: row });
  }

  // Contracts with their question count and last activity, most recent first.
  async function fetchContractSummaries() {
    const rows = await request(
      "chat_messages?select=contract_name,created_at&order=created_at.desc&limit=" + SUMMARY_LIMIT
    );
    const byName = new Map();
    for (const r of rows || []) {
      const g = byName.get(r.contract_name);
      if (g) g.count += 1;
      else byName.set(r.contract_name, { name: r.contract_name, count: 1, last: r.created_at });
    }
    return [...byName.values()].sort((a, b) => (a.last < b.last ? 1 : -1));
  }

  // A contract's latest turns, oldest first.
  async function fetchConversation(contractName) {
    const rows = await request(
      "chat_messages?select=id,question,response,citation,reasoning,created_at" +
        "&contract_name=eq." + encodeURIComponent(contractName) +
        "&order=created_at.desc&limit=" + HISTORY_LIMIT
    );
    return (rows || []).reverse();
  }

  window.ContractDB = { insertFeedback, insertChatMessage, fetchContractSummaries, fetchConversation };
})();

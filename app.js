(function () {
  // All URLs and keys come from config.js (window.APP_CONFIG).
  const CONFIG = window.APP_CONFIG || {};
  // Ingestion: receives the PDF once, right after upload.
  const INGEST_URL = CONFIG.INGEST_WEBHOOK_URL;
  // Chat: receives only the typed message, once per turn.
  const CHAT_URL = CONFIG.CHAT_WEBHOOK_URL;
  if (!INGEST_URL || !CHAT_URL) {
    console.error("Missing webhook URLs. Copy config.example.js to config.js and fill it in.");
  }
  const EMPTY_NAME = "No contract uploaded";

  const $ = (id) => document.getElementById(id);
  const dropZone = $("drop-zone");
  const fileInput = $("file-input");
  const uploadBtn = $("upload-btn");
  const uploadLabel = $("upload-btn-label");
  const frame = $("pdf-frame");
  const fileName = $("file-name");
  const clearBtn = $("clear-btn");
  const errorEl = $("upload-error");
  const form = $("chat-form");
  const input = $("chat-input");
  const sendBtn = form.querySelector("button[type=submit]");
  const messages = $("messages");
  const chips = $("chips");

  let objectUrl = null;
  let contractName = null; // display name of the loaded contract (no extension)
  let pending = false; // a chat request is in flight
  let ingested = false; // the current contract has been indexed successfully
  let ingestToken = 0; // lets a newer upload cancel an older one still in flight

  // Chat is usable only once a contract is indexed and no request is in flight.
  function syncControls() {
    const disabled = pending || !ingested;
    sendBtn.disabled = disabled;
    input.disabled = disabled;
    chips.querySelectorAll(".chip").forEach((c) => (c.disabled = disabled));
  }

  // ---- Chat rendering ----
  function scrollDown(container = messages) {
    container.scrollTop = container.scrollHeight;
  }

  // `container` lets the history view reuse these exact renderers.
  function addMessage(text, who, container = messages) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.textContent = text;
    container.appendChild(el);
    scrollDown(container);
    return el;
  }

  function addTyping() {
    const el = document.createElement("div");
    el.className = "msg bot typing";
    el.setAttribute("aria-label", "Assistant is typing");
    el.innerHTML = "<i></i><i></i><i></i>";
    messages.appendChild(el);
    scrollDown();
    return el;
  }

  // Renders { response, citation[], reasoning } as an assistant reply.
  function addAnswer(data, container = messages) {
    const el = document.createElement("div");
    el.className = "msg bot answer";

    const main = document.createElement("p");
    main.className = "answer-text";
    main.textContent = data.response;
    el.appendChild(main);

    if (data.citation.length) {
      const label = document.createElement("div");
      label.className = "answer-label";
      label.textContent = "Citations";
      el.appendChild(label);

      const list = document.createElement("ul");
      list.className = "citations";
      data.citation.forEach((c) => {
        const li = document.createElement("li");
        li.textContent = c;
        list.appendChild(li);
      });
      el.appendChild(list);
    }

    if (data.reasoning) {
      const label = document.createElement("div");
      label.className = "answer-label";
      label.textContent = "Reasoning";
      el.appendChild(label);

      const why = document.createElement("p");
      why.className = "reasoning";
      why.textContent = data.reasoning;
      el.appendChild(why);
    }

    container.appendChild(el);
    scrollDown(container);
  }

  // Shared with history.js so saved chats render exactly like live ones.
  window.ContractChat = { addMessage, addAnswer };

  // ---- Persistence (Supabase) ----
  // Never blocks or surfaces errors: a failed save is logged and ignored.
  function saveTurn(contract, question, data) {
    try {
      window.ContractDB.insertChatMessage({
        contract_name: contract,
        question,
        response: data.response,
        citation: data.citation.length ? data.citation : null,
        reasoning: data.reasoning || null,
      }).catch((err) => console.warn("Could not save chat message:", err));
    } catch (err) {
      console.warn("Could not save chat message:", err);
    }
  }

  // Loads earlier turns for a contract of the same name, placed above the
  // "contract is loaded" message so history survives a reload. Best effort.
  async function restoreHistory(name, token, anchor) {
    try {
      const rows = await window.ContractDB.fetchConversation(name);
      if (!rows.length || token !== ingestToken || !anchor.isConnected) return;
      const frag = document.createDocumentFragment();
      const divider = document.createElement("div");
      divider.className = "thread-divider";
      divider.textContent = "Earlier conversation";
      frag.appendChild(divider);
      rows.forEach((r) => {
        addMessage(r.question, "user", frag);
        addAnswer(
          { response: r.response, citation: r.citation || [], reasoning: r.reasoning || "" },
          frag
        );
      });
      messages.insertBefore(frag, anchor);
      scrollDown();
    } catch (err) {
      console.warn("Could not load earlier conversation:", err);
    }
  }

  function contractNameFrom(file) {
    const base = (file.name || "").replace(/\.[^./\\]+$/, "").trim();
    return base || "Untitled contract";
  }

  // Normalizes the webhook payload (tolerates n8n wrapping it in an array
  // or returning it as a JSON string).
  function normalize(payload) {
    if (Array.isArray(payload)) payload = payload[0];
    if (typeof payload === "string") payload = JSON.parse(payload);
    if (!payload || typeof payload.response !== "string") {
      throw new Error("Unexpected response format");
    }
    return {
      response: payload.response,
      citation: Array.isArray(payload.citation)
        ? payload.citation.filter((c) => typeof c === "string")
        : [],
      reasoning: typeof payload.reasoning === "string" ? payload.reasoning : "",
    };
  }

  // ---- Webhook ----
  // Sends the PDF as binary form-data (field "data") to the ingestion webhook.
  async function ingestContract(file) {
    const body = new FormData();
    body.append("data", file, file.name);

    const res = await fetch(INGEST_URL, { method: "POST", body });
    if (!res.ok) throw new Error("Ingestion returned status " + res.status);
  }

  // Sends only the typed message to the chat webhook.
  async function askWebhook(message) {
    const body = new FormData();
    body.append("message", message);

    const res = await fetch(CHAT_URL, { method: "POST", body });
    if (!res.ok) throw new Error("Webhook returned status " + res.status);
    const text = await res.text();
    return normalize(JSON.parse(text));
  }

  function setPending(on) {
    pending = on;
    syncControls();
    if (!on && ingested) input.focus();
  }

  async function send(text) {
    text = text.trim();
    if (!text || pending) return;

    addMessage(text, "user");

    if (!ingested) {
      addMessage("Please upload a contract first so I can answer from it.", "bot");
      return;
    }

    const contract = contractName || "Untitled contract";
    setPending(true);
    const typing = addTyping();
    try {
      const data = await askWebhook(text);
      typing.remove();
      addAnswer(data);
      saveTurn(contract, text, data); // after the reply is shown; fire and forget
    } catch (err) {
      typing.remove();
      console.error(err);
      addMessage(
        "Sorry, I couldn't get an answer from the contract service. Please try again.",
        "bot error-msg"
      );
    } finally {
      setPending(false);
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value;
    if (!text.trim() || pending) return;
    input.value = "";
    send(text);
  });

  chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) send(chip.textContent);
  });

  // ---- Contract upload / preview ----
  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = !msg;
  }

  async function loadFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("Please upload a PDF file.");
      return;
    }
    showError("");
    ingested = false;
    contractName = contractNameFrom(file);
    syncControls();
    const token = ++ingestToken;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    frame.src = objectUrl;
    frame.hidden = false;
    dropZone.hidden = true;
    fileName.textContent = file.name;
    fileName.title = file.name;
    clearBtn.hidden = false;
    uploadLabel.textContent = "Replace contract";

    // Index the contract once; chat stays disabled until this succeeds.
    const status = addTyping();
    status.classList.remove("typing");
    status.textContent = "Indexing contract…";
    try {
      await ingestContract(file);
      if (token !== ingestToken) return status.remove(); // superseded by a newer upload
      status.remove();
      ingested = true;
      syncControls();
      const loadedMsg = addMessage("Your contract is loaded. Ask me anything about it.", "bot");
      input.focus();
      restoreHistory(contractName, token, loadedMsg); // not awaited: never delays chat
    } catch (err) {
      status.remove();
      if (token !== ingestToken) return;
      console.error(err);
      clearFile();
      showError("Couldn't index the contract. Please check your connection and upload it again.");
    }
  }

  function clearFile() {
    ingestToken++; // cancel any ingestion still in flight
    ingested = false;
    contractName = null;
    syncControls();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    frame.removeAttribute("src");
    frame.hidden = true;
    dropZone.hidden = false;
    fileInput.value = "";
    fileName.textContent = EMPTY_NAME;
    fileName.removeAttribute("title");
    clearBtn.hidden = true;
    uploadLabel.textContent = "Upload contract";
    showError("");
  }

  uploadBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    loadFile(fileInput.files[0]);
    fileInput.value = "";
  });
  clearBtn.addEventListener("click", clearFile);

  ["dragenter", "dragover"].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
    })
  );
  dropZone.addEventListener("drop", (e) => loadFile(e.dataTransfer.files[0]));

  syncControls(); // chat starts disabled until a contract is indexed
})();

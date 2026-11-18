(function () {
  const WEBHOOK_URL =
    "https://tamaralottering.app.n8n.cloud/webhook-test/fdc550f8-7aa6-4033-a462-f190e1133f84";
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
  let currentFile = null;
  let pending = false;

  // ---- Chat rendering ----
  function scrollDown() {
    messages.scrollTop = messages.scrollHeight;
  }

  function addMessage(text, who) {
    const el = document.createElement("div");
    el.className = "msg " + who;
    el.textContent = text;
    messages.appendChild(el);
    scrollDown();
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
  function addAnswer(data) {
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

    messages.appendChild(el);
    scrollDown();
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
  async function askWebhook(file, message) {
    const body = new FormData();
    body.append("file", file, file.name);
    body.append("message", message);

    const res = await fetch(WEBHOOK_URL, { method: "POST", body });
    if (!res.ok) throw new Error("Webhook returned status " + res.status);
    const text = await res.text();
    return normalize(JSON.parse(text));
  }

  function setPending(on) {
    pending = on;
    sendBtn.disabled = on;
    input.disabled = on;
    if (!on) input.focus();
  }

  async function send(text) {
    text = text.trim();
    if (!text || pending) return;

    addMessage(text, "user");

    if (!currentFile) {
      addMessage("Please upload a contract first so I can answer from it.", "bot");
      return;
    }

    setPending(true);
    const typing = addTyping();
    try {
      const data = await askWebhook(currentFile, text);
      typing.remove();
      addAnswer(data);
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

  function loadFile(file) {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      showError("Please upload a PDF file.");
      return;
    }
    showError("");
    currentFile = file;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    frame.src = objectUrl;
    frame.hidden = false;
    dropZone.hidden = true;
    fileName.textContent = file.name;
    fileName.title = file.name;
    clearBtn.hidden = false;
    uploadLabel.textContent = "Replace contract";
    addMessage("Your contract is loaded. Ask me anything about it.", "bot");
  }

  function clearFile() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    currentFile = null;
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
})();

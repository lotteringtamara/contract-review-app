// Chat history view: lists saved contracts and shows a contract's conversation.
// Reads from Supabase (supabase.js) and renders with app.js's own renderers.
(function () {
  const $ = (id) => document.getElementById(id);
  const btn = $("history-btn");
  const btnLabel = $("history-btn-label");
  const view = $("history-view");
  const toolbar = $("history-toolbar");
  const back = $("history-back");
  const title = $("history-title");
  const body = $("history-body");

  const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  let isOpen = false;
  let requestId = 0; // ignores responses that arrive after the user moved on

  // ---- States ----
  function reset(extraClass) {
    body.replaceChildren();
    body.className = "history-body" + (extraClass ? " " + extraClass : "");
  }

  function renderLoading() {
    reset();
    for (let i = 0; i < 3; i++) {
      const row = document.createElement("div");
      row.className = "skeleton-row";
      row.setAttribute("aria-hidden", "true");
      row.innerHTML = '<span class="skeleton skeleton-title"></span><span class="skeleton skeleton-meta"></span>';
      body.appendChild(row);
    }
    const status = document.createElement("span");
    status.className = "sr-only";
    status.textContent = "Loading chat history";
    body.appendChild(status);
  }

  function renderEmpty(heading, text) {
    reset();
    const box = document.createElement("div");
    box.className = "history-empty";
    const h = document.createElement("p");
    h.className = "history-empty-title";
    h.textContent = heading;
    const p = document.createElement("p");
    p.className = "history-empty-text";
    p.textContent = text;
    box.append(h, p);
    body.appendChild(box);
  }

  function renderError(retry) {
    reset();
    const box = document.createElement("div");
    box.className = "history-empty";
    const banner = document.createElement("div");
    banner.className = "banner banner-danger";
    banner.setAttribute("role", "alert");
    banner.textContent = "We couldn't load your chat history. Please try again.";
    const again = document.createElement("button");
    again.type = "button";
    again.className = "btn btn-secondary";
    again.textContent = "Retry";
    again.addEventListener("click", retry);
    box.append(banner, again);
    body.appendChild(box);
  }

  // ---- Contract list ----
  async function showList() {
    const id = ++requestId;
    toolbar.hidden = true;
    renderLoading();
    try {
      const contracts = await window.ContractDB.fetchContractSummaries();
      if (id !== requestId) return;
      if (!contracts.length) {
        renderEmpty("No chat history yet", "Questions you ask about a contract are saved here.");
        return;
      }
      reset("history-list");
      contracts.forEach((c) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "history-item";
        const name = document.createElement("span");
        name.className = "history-item-name";
        name.textContent = c.name;
        name.title = c.name;
        const meta = document.createElement("span");
        meta.className = "history-item-meta";
        meta.textContent =
          c.count + (c.count === 1 ? " question" : " questions") + " · Last message " + fmt.format(new Date(c.last));
        item.append(name, meta);
        item.addEventListener("click", () => showConversation(c.name));
        body.appendChild(item);
      });
    } catch (err) {
      console.error(err);
      if (id !== requestId) return;
      renderError(showList);
    }
  }

  // ---- One contract's conversation ----
  async function showConversation(name) {
    const id = ++requestId;
    title.textContent = name;
    title.title = name;
    toolbar.hidden = false;
    renderLoading();
    try {
      const rows = await window.ContractDB.fetchConversation(name);
      if (id !== requestId) return;
      if (!rows.length) {
        renderEmpty("No messages", "This contract has no saved questions.");
        return;
      }
      reset("messages"); // same thread styling as the live chat
      rows.forEach((r) => {
        window.ContractChat.addMessage(r.question, "user", body);
        window.ContractChat.addAnswer(
          { response: r.response, citation: r.citation || [], reasoning: r.reasoning || "" },
          body
        );
      });
      body.scrollTop = body.scrollHeight;
    } catch (err) {
      console.error(err);
      if (id !== requestId) return;
      renderError(() => showConversation(name));
    }
  }

  // ---- Open / close ----
  function setOpen(on) {
    isOpen = on;
    view.hidden = !on;
    btn.setAttribute("aria-expanded", String(on));
    btnLabel.textContent = on ? "Back to chat" : "Chat history";
    if (on) showList(); // refetch on every open so new messages always appear
    else requestId++;
  }

  btn.addEventListener("click", () => setOpen(!isOpen));
  back.addEventListener("click", showList);
})();

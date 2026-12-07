// Feedback form (frontend only).
// Independent of app.js: it does not touch the upload or chat integrations.
(function () {
  const $ = (id) => document.getElementById(id);

  const dialog = $("feedback-dialog");
  const openBtn = $("feedback-btn");
  const form = $("feedback-form");
  const success = $("feedback-success");
  const desc = $("feedback-desc");
  const banner = $("feedback-banner");
  const submitBtn = $("feedback-submit");
  const submitLabel = $("feedback-submit-label");
  const spinner = submitBtn.querySelector(".spinner");
  const cancelBtn = $("feedback-cancel");
  const ratingGroup = form.querySelector(".rating");

  const fields = {
    rating: { errorEl: $("rating-error") },
    comment: { input: $("feedback-comment"), errorEl: $("comment-error") },
    name: { input: $("feedback-name"), errorEl: $("name-error") },
    email: { input: $("feedback-email"), errorEl: $("email-error") },
  };

  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let submitting = false;

  // Inserts into the Supabase `feedback` table (see supabase.js).
  function submitFeedback(payload) {
    return window.ContractDB.insertFeedback({
      rating: payload.rating,
      feedback: payload.comment,
      name: payload.name,
      email: payload.email,
    });
  }

  // ---- Validation ----
  function setError(name, message) {
    const f = fields[name];
    f.errorEl.textContent = message;
    f.errorEl.hidden = !message;
    if (name === "rating") {
      if (message) ratingGroup.dataset.invalid = "true";
      else delete ratingGroup.dataset.invalid;
    } else if (message) {
      f.input.setAttribute("aria-invalid", "true");
    } else {
      f.input.removeAttribute("aria-invalid");
    }
  }

  function clearErrors() {
    Object.keys(fields).forEach((n) => setError(n, ""));
    banner.hidden = true;
  }

  function readValues() {
    const checked = form.querySelector('input[name="rating"]:checked');
    return {
      rating: checked ? Number(checked.value) : null,
      comment: fields.comment.input.value.trim(),
      name: fields.name.input.value.trim(),
      email: fields.email.input.value.trim(),
    };
  }

  // Returns the first invalid field name, or null.
  function validate(values) {
    const errors = {};
    if (!Number.isInteger(values.rating) || values.rating < 1 || values.rating > 5) {
      errors.rating = "Choose a rating from 1 to 5.";
    }
    if (!values.comment) errors.comment = "Enter your feedback.";
    else if (values.comment.length > 1000) errors.comment = "Feedback must be 1000 characters or fewer.";
    if (values.name.length > 100) errors.name = "Name must be 100 characters or fewer.";
    if (values.email && (values.email.length > 200 || !EMAIL_RE.test(values.email))) {
      errors.email = "Enter a valid email address, or leave it blank.";
    }

    Object.keys(fields).forEach((n) => setError(n, errors[n] || ""));
    return ["rating", "comment", "name", "email"].find((n) => errors[n]) || null;
  }

  // ---- UI state ----
  function setSubmitting(on) {
    submitting = on;
    submitBtn.disabled = on;
    submitBtn.setAttribute("aria-busy", String(on));
    cancelBtn.disabled = on;
    spinner.hidden = !on;
    submitLabel.textContent = on ? "Sending…" : "Send feedback";
    form.querySelectorAll("input, textarea").forEach((el) => (el.disabled = on));
  }

  function showForm() {
    success.hidden = true;
    form.hidden = false;
    desc.hidden = false;
  }

  function resetForm() {
    form.reset();
    clearErrors();
    setSubmitting(false);
    showForm();
  }

  // ---- Events ----
  openBtn.addEventListener("click", () => {
    if (!dialog.open) dialog.showModal();
  });

  dialog.addEventListener("click", (e) => {
    // Click on the backdrop (the dialog element itself) closes it.
    if (e.target === dialog && !submitting) dialog.close();
  });
  dialog.querySelectorAll("[data-feedback-close]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!submitting) dialog.close();
    })
  );
  // Esc must not discard an in-flight submission.
  dialog.addEventListener("cancel", (e) => {
    if (submitting) e.preventDefault();
  });
  // Start fresh each time the dialog opens after being closed.
  dialog.addEventListener("close", resetForm);

  // Clear a field's error as soon as the user fixes it.
  form.addEventListener("input", (e) => {
    const t = e.target;
    if (t.name === "rating") setError("rating", "");
    else if (fields[t.name]) setError(t.name, "");
    banner.hidden = true;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return; // prevents duplicate submissions

    banner.hidden = true;
    const values = readValues();
    const firstInvalid = validate(values);
    if (firstInvalid) {
      const target = firstInvalid === "rating" ? form.querySelector(".rating-input") : fields[firstInvalid].input;
      target.focus();
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        rating: values.rating,
        comment: values.comment,
        name: values.name || null,
        email: values.email || null,
      });
      form.hidden = true;
      desc.hidden = true;
      success.hidden = false;
      $("feedback-done").focus();
    } catch (err) {
      console.error(err);
      banner.hidden = false;
    } finally {
      setSubmitting(false);
    }
  });
})();

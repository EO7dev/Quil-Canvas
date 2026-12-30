// Run only in the trusted studio document. No project callbacks or HTML input.
export function askScope(review) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Where should this change apply?");
    dialog.className = "scope-dialog";
    const add = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      dialog.append(el);
      return el;
    };
    const title = add("h2", "Where should this change apply?");
    title.tabIndex = -1;
    const identity = review.identity;
    add(
      "div",
      identity.component +
        " · " +
        identity.slot +
        " · " +
        identity.pageOwner +
        " · " +
        review.range[0] +
        "–" +
        (review.range[1] ?? "∞") +
        "px (upper limit excluded)",
    );
    const names = {
      instance: "This instance only",
      page: "Entire page",
      global: "Global component",
    };
    let done = false;
    function finish(decision) {
      if (done) return;
      done = true;
      document.removeEventListener("lostpointercapture", lost, true);
      dialog.close();
      dialog.remove();
      resolve({ ...decision, command: review.command });
    }
    function cancel() {
      finish({ scope: "cancel" });
    }
    function lost(e) {
      if (!dialog.contains(e.target)) cancel();
    }
    function button(text, click) {
      const el = add("button", text);
      el.onclick = click;
      return el;
    }
    for (const option of review.choices) {
      const choice = button(names[option.scope], () => {
        if (option.reason) return;
        if (option.scope === "instance") return finish({ scope: "instance" });
        for (const b of dialog.querySelectorAll("button")) b.disabled = true;
        button("Confirm " + names[option.scope].toLowerCase(), () =>
          finish({ scope: option.scope, confirmed: true }),
        ).focus();
        button("Cancel", cancel);
      });
      choice.disabled = !!option.reason;
      const location = option.source
        ? option.source.file +
          " [" +
          option.source.start +
          ", " +
          option.source.end +
          ")"
        : "No verified source";
      add(
        "div",
        location + " · " + (option.affected.join(", ") || "No confirmed uses"),
      );
      if (option.overrides.length)
        add("div", "Protected overrides · " + option.overrides.join(", "));
      if (option.unknown.length)
        add("div", "Unknown coverage · " + option.unknown.join(", "));
      if (option.reason) add("div", option.reason);
    }
    button(
      review.choices.every((o) => o.reason) ? "Cancel and inspect" : "Cancel",
      cancel,
    );
    dialog.oncancel = cancel;
    dialog.onclose = cancel;
    dialog.onclick = (e) => {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          cancel();
      }
    };
    document.addEventListener("lostpointercapture", lost, true);
    document.body.append(dialog);
    dialog.showModal();
    title.focus();
  });
}

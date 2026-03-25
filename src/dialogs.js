function ensureModalRoot() {
  let root = document.getElementById("modal-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "modal-root";
    root.style.pointerEvents = "none";
    document.body.appendChild(root);
  }
  return root;
}

function buildModalMarkup({ title, bodyHtml, actions, titleId }) {
  return `
      <div class="modal-backdrop" data-role="modal-backdrop">
        <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
          <form class="modal-form" data-role="modal-form">
            <header class="modal-header">
              <h3 id="${titleId}">${title}</h3>
            </header>
            <section class="modal-body">${bodyHtml}</section>
            <footer class="modal-footer">
              ${actions
                .map(
                  (a) =>
                    `<button type="${a.type || "button"}" data-action="${a.action}" class="btn ${
                      a.danger ? "btn-danger" : a.primary ? "btn-primary" : "btn-ghost"
                    }">${a.label}</button>`
                )
                .join("")}
            </footer>
          </form>
        </div>
      </div>
    `;
}

function getModalFocusableElements(modalCard) {
  if (!modalCard) return [];
  return Array.from(
    modalCard.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true");
}

function getNextTrapIndex(currentIndex, focusableCount, isShiftTab) {
  if (!Number.isFinite(focusableCount) || focusableCount <= 1) {
    return 0;
  }
  const index = Number.isFinite(currentIndex) ? currentIndex : 0;
  if (index < 0 || index >= focusableCount) {
    return isShiftTab ? focusableCount - 1 : 0;
  }
  return isShiftTab ? (index - 1 + focusableCount) % focusableCount : (index + 1) % focusableCount;
}

function resolveInitialModalFocusTarget(modalCard, focusableElements) {
  if (Array.isArray(focusableElements) && focusableElements[0]) {
    return focusableElements[0];
  }
  return modalCard;
}

function restoreFocusIfPossible(openerEl) {
  if (!openerEl || typeof openerEl.focus !== "function") return false;
  if ("isConnected" in openerEl && openerEl.isConnected === false) return false;
  try {
    openerEl.focus();
    return true;
  } catch {
    return false;
  }
}

function resolveModalKeyBehavior({ key, shiftKey, activeIndex, focusableCount }) {
  if (key === "Escape") {
    return { type: "close", action: "cancel" };
  }
  if (key !== "Tab") return null;
  return {
    type: "focus",
    nextIndex: getNextTrapIndex(activeIndex, focusableCount, Boolean(shiftKey))
  };
}

function renderModal({ title, bodyHtml, actions, onSubmit }) {
  const root = ensureModalRoot();

  return new Promise((resolve) => {
    const openerEl = document.activeElement;
    const titleId = `modal-title-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    root.style.pointerEvents = "auto";
    root.innerHTML = buildModalMarkup({ title, bodyHtml, actions, titleId });

    const backdrop = root.querySelector("[data-role='modal-backdrop']");
    const modalCard = root.querySelector(".modal-card");
    const form = root.querySelector("[data-role='modal-form']");

    function cleanup(result) {
      root.innerHTML = "";
      root.style.pointerEvents = "none";
      restoreFocusIfPossible(openerEl);
      resolve(result);
    }

    const initialFocusable = getModalFocusableElements(modalCard);
    const initialFocusTarget = resolveInitialModalFocusTarget(modalCard, initialFocusable);
    if (initialFocusTarget && typeof initialFocusTarget.focus === "function") {
      initialFocusTarget.focus();
    }

    modalCard.addEventListener("keydown", (e) => {
      const behavior = resolveModalKeyBehavior({
        key: e.key,
        shiftKey: e.shiftKey,
        activeIndex: getModalFocusableElements(modalCard).indexOf(document.activeElement),
        focusableCount: getModalFocusableElements(modalCard).length
      });
      if (!behavior) return;
      if (behavior.type === "close") {
        e.preventDefault();
        cleanup({ action: behavior.action, values: null });
        return;
      }
      if (behavior.type === "focus") {
        e.preventDefault();
        const focusables = getModalFocusableElements(modalCard);
        if (focusables.length === 0) {
          modalCard.focus();
          return;
        }
        const target = focusables[behavior.nextIndex] || focusables[0];
        target.focus();
      }
    });

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        cleanup({ action: "cancel", values: null });
      }
    });

    form.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      if (btn.type !== "submit") {
        cleanup({ action, values: null });
      }
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const values = Object.fromEntries(fd.entries());
      if (onSubmit) {
        const ok = onSubmit(values);
        if (!ok) return;
      }
      cleanup({ action: "submit", values });
    });
  });
}

function esc(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createDialogs() {
  return {
    async info(message, title = "提示") {
      await renderModal({
        title,
        bodyHtml: `<p class="modal-message">${esc(message)}</p>`,
        actions: [{ action: "ok", label: "知道了", primary: true }]
      });
    },

    async confirm({ title = "确认", message, confirmText = "确认", danger = false }) {
      const result = await renderModal({
        title,
        bodyHtml: `<p class="modal-message">${esc(message)}</p>`,
        actions: [
          { action: "cancel", label: "取消" },
          { action: "ok", label: confirmText, primary: !danger, danger }
        ]
      });
      return result.action === "ok";
    },

    async textInput({ title, label, value = "", placeholder = "", submitText = "确定" }) {
      const result = await renderModal({
        title,
        bodyHtml: `
          <label class="field-label">
            <span>${esc(label)}</span>
            <input name="value" type="text" value="${esc(value)}" placeholder="${esc(placeholder)}" required />
          </label>
        `,
        actions: [
          { action: "cancel", label: "取消" },
          { action: "submit", label: submitText, type: "submit", primary: true }
        ]
      });
      if (result.action !== "submit") return null;
      return result.values.value ?? "";
    },

    async selectInput({ title, label, value, options, submitText = "确定" }) {
      const optionHtml = options
        .map((o) => `<option value="${esc(o.value)}" ${o.value === value ? "selected" : ""}>${esc(o.label)}</option>`)
        .join("");
      const result = await renderModal({
        title,
        bodyHtml: `
          <label class="field-label">
            <span>${esc(label)}</span>
            <select name="value">${optionHtml}</select>
          </label>
        `,
        actions: [
          { action: "cancel", label: "取消" },
          { action: "submit", label: submitText, type: "submit", primary: true }
        ]
      });
      if (result.action !== "submit") return null;
      return result.values.value;
    },

    async taskForm({ title, initial, columns }) {
      const colOptions = columns
        .map(
          (c) =>
            `<option value="${esc(c.id)}" ${c.id === (initial?.statusColumnId || columns[0]?.id) ? "selected" : ""}>${esc(
              c.name
            )}</option>`
        )
        .join("");

      const result = await renderModal({
        title,
        bodyHtml: `
          <div class="form-grid">
            <label class="field-label">
              <span>标题</span>
              <input name="title" type="text" value="${esc(initial?.title || "")}" required />
            </label>
            <label class="field-label">
              <span>描述</span>
              <textarea name="description" rows="3">${esc(initial?.description || "")}</textarea>
            </label>
            <label class="field-label">
              <span>优先级</span>
              <select name="priority">
                <option value="high" ${initial?.priority === "high" ? "selected" : ""}>高</option>
                <option value="medium" ${initial?.priority !== "high" && initial?.priority !== "low" ? "selected" : ""}>中</option>
                <option value="low" ${initial?.priority === "low" ? "selected" : ""}>低</option>
              </select>
            </label>
            <label class="field-label">
              <span>截止日期</span>
              <input name="dueDate" type="datetime-local" value="${esc(initial?.dueDate || "")}" />
            </label>
            <label class="field-label">
              <span>所在列</span>
              <select name="columnId">${colOptions}</select>
            </label>
          </div>
        `,
        actions: [
          { action: "cancel", label: "取消" },
          { action: "submit", label: "保存", type: "submit", primary: true }
        ]
      });

      if (result.action !== "submit") return null;
      return {
        title: result.values.title ?? "",
        description: result.values.description ?? "",
        priority: result.values.priority ?? "medium",
        dueDate: result.values.dueDate || null,
        columnId: result.values.columnId
      };
    }
  };
}

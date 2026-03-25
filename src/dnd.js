export function moveTask(state, payload) {
  const next = structuredClone(state);
  const { fromCol, toCol, fromIndex, toIndex } = payload;
  const from = [...next.columnTaskIds[fromCol]];
  const to = fromCol === toCol ? from : [...next.columnTaskIds[toCol]];
  const [taskId] = from.splice(fromIndex, 1);
  const insertIndex = toIndex == null ? to.length : toIndex;
  to.splice(insertIndex, 0, taskId);
  next.columnTaskIds[fromCol] = from;
  next.columnTaskIds[toCol] = to;
  next.tasks[taskId].statusColumnId = toCol;
  return next;
}

export function installDnd(root, handlers) {
  let dragging = null;
  let activeDropCol = null;

  function clearDropActive() {
    if (!activeDropCol) return;
    activeDropCol.classList.remove("drop-active");
    activeDropCol = null;
  }

  root.addEventListener("dragstart", (e) => {
    const card = e.target.closest("[data-task-id]");
    if (!card) return;
    const fromCol = card.getAttribute("data-column-id");
    const taskId = card.getAttribute("data-task-id");
    const fromIndex = Number(card.getAttribute("data-index"));
    dragging = { taskId, fromCol, fromIndex };
    card.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
  });

  root.addEventListener("dragend", () => {
    clearDropActive();
    const draggingCard = root.querySelector(".card.dragging");
    if (draggingCard) {
      draggingCard.classList.remove("dragging");
    }
    dragging = null;
  });

  root.addEventListener("dragover", (e) => {
    if (!dragging) return;
    const colEl = e.target.closest("[data-drop-col]");
    if (colEl) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (activeDropCol !== colEl) {
        clearDropActive();
        activeDropCol = colEl;
        activeDropCol.classList.add("drop-active");
      }
    }
  });

  root.addEventListener("drop", (e) => {
    if (!dragging) return;
    const colEl = e.target.closest("[data-drop-col]");
    if (!colEl) return;
    e.preventDefault();

    const toCol = colEl.getAttribute("data-drop-col");
    const targetCard = e.target.closest("[data-task-id]");
    const toIndex = targetCard ? Number(targetCard.getAttribute("data-index")) : null;
    const movedTaskId = dragging.taskId;

    handlers.onMove({
      taskId: movedTaskId,
      fromCol: dragging.fromCol,
      toCol,
      fromIndex: dragging.fromIndex,
      toIndex
    });

    setTimeout(() => {
      const movedCard = root.querySelector(`[data-task-id="${movedTaskId}"]`);
      if (movedCard) {
        movedCard.classList.add("drop-bounce");
        movedCard.addEventListener(
          "animationend",
          () => {
            movedCard.classList.remove("drop-bounce");
          },
          { once: true }
        );
      }
    }, 0);

    clearDropActive();
    dragging = null;
  });
}

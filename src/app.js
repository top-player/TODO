import { COLUMN_SORT_MODES, DEFAULT_FILTERS, PRIORITIES } from "./constants.js";
import { createDialogs } from "./dialogs.js";
import { moveTask, installDnd } from "./dnd.js";
import { filterTasks } from "./filters.js";
import { moveTaskToColumnTail } from "./mobile-move.js";
import { validateColumnName, validateDueDate, validateTaskTitle } from "./modals.js";
import { runStressBenchmark } from "./perf-stress.js";
import { renderApp } from "./render.js";
import { sortSingleColumn } from "./sort.js";
import { createDefaultState, loadState, parseImportedState, saveState } from "./state.js";
import { createToast } from "./toast.js";
import { createColumnId, createTaskId, ensureUniqueId } from "./utils/id.js";

function nowIso() {
  return new Date().toISOString();
}


function resolveMoveDefaultColumnId(currentColumnId, options) {
  const selectableValues = Array.isArray(options)
    ? options
        .filter((option) => {
          if (typeof option === "string") return option.length > 0;
          if (!option || typeof option.value !== "string" || option.value.length === 0) return false;
          return option.disabled !== true;
        })
        .map((option) => (typeof option === "string" ? option : option.value))
    : [];

  if (selectableValues.length === 0) return null;
  if (typeof currentColumnId === "string" && selectableValues.includes(currentColumnId)) {
    return currentColumnId;
  }
  return selectableValues[0];
}

function resolveCardClickIntent({ taskId, action }) {
  if (action !== "toggle-details") return null;
  if (typeof taskId !== "string" || taskId.length === 0) return null;
  return {
    type: "toggle-details",
    taskId
  };
}

function clone(obj) {
  return structuredClone(obj);
}

function getVisibleTaskIds(state, filters) {
  const tasks = Object.values(state.tasks);
  return filterTasks(tasks, filters, new Date().toISOString().slice(0, 10)).map((t) => t.id);
}

function exportRawRecovery(raw, reason) {
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `todo-board-recovery-${reason}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename, text, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function makeBackupFilename() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `todo-board-backup-${y}${m}${d}-${hh}${mm}${ss}.json`;
}

function getSaveController() {
  let status = "saved";
  let lastRetry = 0;
  return {
    getStatus() {
      return status;
    },
    markUnsaved() {
      status = "unsaved";
    },
    markSaved() {
      status = "saved";
    },
    canRetry() {
      const now = Date.now();
      if (now - lastRetry < 300) return false;
      lastRetry = now;
      return true;
    }
  };
}

async function confirmTwice(dialogs, message, title = "二次确认") {
  const first = await dialogs.confirm({ title, message, confirmText: "继续", danger: true });
  if (!first) return false;
  return dialogs.confirm({ title, message: "请再次确认", confirmText: "确认", danger: true });
}

function validateTaskInput(input) {
  const vt = validateTaskTitle(input.title);
  if (!vt.ok) return vt;

  const vd = validateDueDate((input.dueDate || "").trim());
  if (!vd.ok) return vd;

  const p = PRIORITIES.includes(input.priority) ? input.priority : "medium";

  return {
    ok: true,
    value: {
      title: vt.value,
      description: String(input.description || "").trim(),
      priority: p,
      dueDate: vd.value,
      columnId: input.columnId
    }
  };
}

function applyColumnSortAndPersistMode(state, columnId, mode, updatedAt = nowIso()) {
  if (!COLUMN_SORT_MODES.includes(mode)) {
    return state;
  }
  if (!columnId) {
    return state;
  }

  const next = sortSingleColumn(state, columnId, mode);
  next.meta = next.meta && typeof next.meta === "object" ? next.meta : {};
  next.meta.columnSortModes =
    next.meta.columnSortModes && typeof next.meta.columnSortModes === "object" ? next.meta.columnSortModes : {};
  next.meta.columnSortModes[columnId] = mode;
  next.meta.lastUpdatedAt = updatedAt;
  return next;
}

function applyActiveSortModes(state, columnIds) {
  const persistedModes = state?.meta?.columnSortModes;
  if (!persistedModes || typeof persistedModes !== "object") {
    return state;
  }

  let next = state;
  for (const colId of new Set(columnIds.filter(Boolean))) {
    const mode = persistedModes[colId];
    if (!COLUMN_SORT_MODES.includes(mode)) {
      continue;
    }
    next = sortSingleColumn(next, colId, mode);
  }
  return next;
}

function setup() {
  const root = document.getElementById("app");
  if (!root) return;

  const dialogs = createDialogs();
  const loaded = loadState(localStorage);
  let state = loaded.state || createDefaultState();
  state = applyActiveSortModes(
    state,
    Array.isArray(state.columns) ? state.columns.map((col) => col.id) : []
  );
  const saveCtrl = getSaveController();
  const toast = createToast(root);
  let filters = { ...DEFAULT_FILTERS };
  let searchComposing = false;
  const expandedTaskIds = new Set();

  function captureSearchCaret() {
    const searchInput = root.querySelector("[data-role='search']");
    if (!searchInput || document.activeElement !== searchInput) {
      return null;
    }
    return {
      start: searchInput.selectionStart,
      end: searchInput.selectionEnd,
      direction: searchInput.selectionDirection || "none"
    };
  }

  function setSearchKeyword(value) {
    const nextValue = String(value ?? "");
    if (filters.keyword === nextValue) return;
    filters.keyword = nextValue;
    paint({ preserveSearchFocus: true });
  }

  function persist(next) {
    try {
      saveState(next, localStorage);
      saveCtrl.markSaved();
    } catch {
      saveCtrl.markUnsaved();
      toast.show("未保存（本地存储失败）", "error");
    }
  }

  function paint(options = {}) {
    const caret = options.preserveSearchFocus ? captureSearchCaret() : null;
    const visibleTaskIds = getVisibleTaskIds(state, filters);
      renderApp(root, state, visibleTaskIds, filters, expandedTaskIds);
    const board = root.querySelector(".board");
    if (board) {
        installDnd(board, {
          onMove(payload) {
            const next = applyActiveSortModes(moveTask(state, payload), [payload.fromCol, payload.toCol]);
            next.meta.lastUpdatedAt = nowIso();
            state = next;
            persist(state);
            paint();
          }
      });
    }

    const toastRoot = root.querySelector("#toast-root");
    if (saveCtrl.getStatus() === "unsaved" && toastRoot) {
      toastRoot.innerHTML =
        '<div class="save-banner">未保存（本地存储失败） <button type="button" data-action="retry-save">重试保存</button></div>';
    }

    if (caret) {
      const searchInput = root.querySelector("[data-role='search']");
      if (searchInput) {
        searchInput.focus();
        const len = searchInput.value.length;
        const start = Math.min(caret.start ?? len, len);
        const end = Math.min(caret.end ?? len, len);
        searchInput.setSelectionRange(start, end, caret.direction);
      }
    }
  }

  async function handleRecovery() {
    if (!loaded.recovery) return;
    const readable = loaded.recovery.reason === "parse_failure" ? "数据解析失败" : "数据迁移失败";
    await dialogs.info(`${readable}，已进入恢复流程。`, "恢复提示");
    const exportOk = await dialogs.confirm({
      title: "导出损坏数据",
      message: "建议先导出原始损坏数据，再执行重置。",
      confirmText: "导出数据"
    });
    if (exportOk) {
      exportRawRecovery(loaded.recovery.raw, loaded.recovery.reason);
    }

    const doReset = await confirmTwice(dialogs, "检测到损坏数据，是否重置为默认数据？", "重置确认");
    if (doReset) {
      state = createDefaultState();
      saveState(state, localStorage);
      paint();
      await dialogs.info("已重置为默认数据。", "完成");
    }
  }

  root.addEventListener("compositionstart", (e) => {
    const el = e.target;
    if (el.matches("[data-role='search']")) {
      searchComposing = true;
    }
  });

  root.addEventListener("compositionend", (e) => {
    const el = e.target;
    if (el.matches("[data-role='search']")) {
      searchComposing = false;
      setSearchKeyword(el.value);
    }
  });

  root.addEventListener("input", (e) => {
    const el = e.target;
    if (el.matches("[data-role='search']")) {
      if (searchComposing) return;
      setSearchKeyword(el.value);
    }
  });

  root.addEventListener("search", (e) => {
    const el = e.target;
    if (el.matches("[data-role='search']")) {
      setSearchKeyword(el.value);
    }
  });

  root.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches("[data-role='priority-filter']")) {
      filters.priority = el.value;
      paint();
    }
    if (el.matches("[data-role='due-filter']")) {
      filters.dueStatus = el.value;
      paint();
    }
  });

  root.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.getAttribute("data-action");
    const cardIntent = resolveCardClickIntent({
      taskId: btn.getAttribute("data-task-id"),
      action
    });

    if (cardIntent?.type === "toggle-details") {
      if (!state.tasks[cardIntent.taskId]) return;
      if (expandedTaskIds.has(cardIntent.taskId)) {
        expandedTaskIds.delete(cardIntent.taskId);
      } else {
        expandedTaskIds.add(cardIntent.taskId);
      }
      paint({ preserveSearchFocus: true });
      return;
    }

    if (action === "retry-save") {
      if (!saveCtrl.canRetry()) return;
      persist(state);
      paint();
      return;
    }

    if (action === "export-file") {
      try {
        const content = JSON.stringify(state, null, 2);
        downloadTextFile(makeBackupFilename(), content, "application/json");
        toast.show("已导出备份文件", "info");
      } catch {
        await dialogs.info("导出失败，请稍后重试", "导出失败");
      }
      return;
    }

    if (action === "import-file") {
      const fileInput = root.querySelector("#import-file-input");
      if (!fileInput) return;
      fileInput.value = "";
      fileInput.click();
      return;
    }

    if (action === "new-task") {
      const input = await dialogs.taskForm({ title: "新建任务", initial: null, columns: state.columns });
      if (!input) return;

      const vi = validateTaskInput(input);
      if (!vi.ok) {
        await dialogs.info(vi.message, "输入有误");
        return;
      }

      const colId = vi.value.columnId || state.columns[0]?.id;
      if (!colId) return;

      const next = clone(state);
      const id = ensureUniqueId(createTaskId, (x) => Boolean(next.tasks[x]));
      const ts = nowIso();
      next.tasks[id] = {
        id,
        title: vi.value.title,
        description: vi.value.description,
        priority: vi.value.priority,
        dueDate: vi.value.dueDate,
        statusColumnId: colId,
        createdAt: ts,
        updatedAt: ts
      };
      next.columnTaskIds[colId].unshift(id);
      const resorted = applyActiveSortModes(next, [colId]);
      resorted.meta.lastUpdatedAt = ts;
      state = resorted;
      expandedTaskIds.delete(id);
      persist(state);
      paint();
      return;
    }

    if (action === "edit-task") {
      const taskId = btn.getAttribute("data-task-id");
      const task = state.tasks[taskId];
      if (!task) return;

      const input = await dialogs.taskForm({ title: "编辑任务", initial: task, columns: state.columns });
      if (!input) return;

      const vi = validateTaskInput(input);
      if (!vi.ok) {
        await dialogs.info(vi.message, "输入有误");
        return;
      }

      const next = clone(state);
      const oldCol = next.tasks[taskId].statusColumnId;
      const newCol = vi.value.columnId || oldCol;

      next.tasks[taskId] = {
        ...next.tasks[taskId],
        title: vi.value.title,
        description: vi.value.description,
        priority: vi.value.priority,
        dueDate: vi.value.dueDate,
        statusColumnId: newCol,
        updatedAt: nowIso()
      };

      if (oldCol !== newCol) {
        next.columnTaskIds[oldCol] = next.columnTaskIds[oldCol].filter((id) => id !== taskId);
        next.columnTaskIds[newCol].unshift(taskId);
      }

      const resorted = applyActiveSortModes(next, [oldCol, newCol]);
      resorted.meta.lastUpdatedAt = nowIso();
      state = resorted;
      persist(state);
      paint();
      return;
    }

    if (action === "delete-task") {
      const ok = await confirmTwice(dialogs, "确认删除任务？", "删除任务");
      if (!ok) return;

      const taskId = btn.getAttribute("data-task-id");
      const next = clone(state);
      delete next.tasks[taskId];
      expandedTaskIds.delete(taskId);
      for (const colId of Object.keys(next.columnTaskIds)) {
        next.columnTaskIds[colId] = next.columnTaskIds[colId].filter((id) => id !== taskId);
      }
      const resorted = applyActiveSortModes(next, Object.keys(next.columnTaskIds));
      resorted.meta.lastUpdatedAt = nowIso();
      state = resorted;
      persist(state);
      paint();
      return;
    }

    if (action === "move-task") {
      const taskId = btn.getAttribute("data-task-id");
      const task = taskId ? state.tasks[taskId] : null;
      const options = state.columns.map((c) => ({ label: c.name, value: c.id }));
      const defaultColumnId = resolveMoveDefaultColumnId(task?.statusColumnId, options);
      const targetColId = await dialogs.selectInput({
        title: "移动任务",
        label: "目标列",
        value: defaultColumnId,
        options,
        submitText: "移动"
      });
      if (!targetColId) return;

      const fromColId = task?.statusColumnId;
      const next = applyActiveSortModes(moveTaskToColumnTail(state, taskId, targetColId), [fromColId, targetColId]);
      next.meta.lastUpdatedAt = nowIso();
      state = next;
      persist(state);
      paint();
      return;
    }

    if (action === "new-col") {
      const input = await dialogs.textInput({
        title: "新增列",
        label: "列名",
        value: "",
        placeholder: "例如：阻塞",
        submitText: "新增"
      });
      if (input == null) return;

      const vc = validateColumnName(input, state.columns);
      if (!vc.ok) {
        await dialogs.info(vc.message, "输入有误");
        return;
      }

      const next = clone(state);
      const id = ensureUniqueId(
        createColumnId,
        (x) => next.columns.some((col) => col.id === x) || Object.hasOwn(next.columnTaskIds, x)
      );
      const ts = nowIso();
      next.columns.push({ id, name: vc.value, createdAt: ts, updatedAt: ts });
      next.columnTaskIds[id] = [];
      next.meta.lastUpdatedAt = ts;
      state = next;
      persist(state);
      paint();
      return;
    }

    if (action === "rename-col") {
      const colId = btn.getAttribute("data-col-id");
      const col = state.columns.find((c) => c.id === colId);
      if (!col) return;

      const input = await dialogs.textInput({ title: "重命名列", label: "列名", value: col.name, submitText: "保存" });
      if (input == null) return;

      const vc = validateColumnName(input, state.columns, col.id);
      if (!vc.ok) {
        await dialogs.info(vc.message, "输入有误");
        return;
      }

      const next = clone(state);
      const target = next.columns.find((c) => c.id === colId);
      target.name = vc.value;
      target.updatedAt = nowIso();
      next.meta.lastUpdatedAt = nowIso();
      state = next;
      persist(state);
      paint();
      return;
    }

    if (action === "delete-col") {
      if (state.columns.length <= 1) {
        await dialogs.info("至少保留一列", "无法删除");
        return;
      }

      const colId = btn.getAttribute("data-col-id");
      const source = state.columns.find((c) => c.id === colId);
      if (!source) return;

      const confirmed = await confirmTwice(dialogs, `确认删除列“${source.name}”？`, "删除列");
      if (!confirmed) return;

      const options = state.columns
        .filter((c) => c.id !== colId)
        .map((c) => ({ label: c.name, value: c.id }));
      const targetColId = await dialogs.selectInput({
        title: "迁移任务",
        label: "请选择迁移目标列",
        value: options[0]?.value,
        options,
        submitText: "确认迁移"
      });
      if (!targetColId) return;

      const next = clone(state);
      const movedIds = [...(next.columnTaskIds[colId] || [])];
      next.columnTaskIds[targetColId] = [...next.columnTaskIds[targetColId], ...movedIds];
        for (const id of movedIds) {
          if (next.tasks[id]) {
            next.tasks[id].statusColumnId = targetColId;
            next.tasks[id].updatedAt = nowIso();
          }
        }
      delete next.columnTaskIds[colId];
      next.columns = next.columns.filter((c) => c.id !== colId);
      const resorted = applyActiveSortModes(next, [targetColId]);
      resorted.meta.lastUpdatedAt = nowIso();
      state = resorted;
      persist(state);
      paint();
    }
  });

  root.addEventListener("change", async (e) => {
    const el = e.target;
    if (el.matches(".col-sort-select")) {
      const mode = el.value;
      const colId = el.getAttribute("data-col-id");
      if (!mode || !colId) return;

      state = applyColumnSortAndPersistMode(state, colId, mode, nowIso());
      persist(state);
      paint({ preserveSearchFocus: true });
      toast.show(mode === "priority" ? "已按优先级排序该列" : mode === "dueDate" ? "已按截止日期排序该列" : "已按创建时间排序该列", "info");
      return;
    }

    if (!el.matches("#import-file-input")) return;
    const file = el.files?.[0];
    if (!file) return;

    const confirmed = await confirmTwice(
      dialogs,
      "导入会覆盖当前数据。建议先导出备份，是否继续导入？",
      "导入确认"
    );
    if (!confirmed) return;

    try {
      const raw = await file.text();
      const imported = parseImportedState(raw);
      imported.meta = imported.meta || {};
      imported.meta.lastUpdatedAt = nowIso();
      state = applyActiveSortModes(
        imported,
        Array.isArray(imported.columns) ? imported.columns.map((col) => col.id) : []
      );
      persist(state);
      paint();
      toast.show("导入成功", "info");
    } catch {
      await dialogs.info("导入失败：文件格式无效或版本不支持", "导入失败");
    }
  });

  paint();
  handleRecovery();
}

if (typeof window !== "undefined") {
  setup();
}

if (typeof globalThis !== "undefined" && globalThis.__TODO_TEST__ === true) {
  const existingHooks =
    globalThis.__todoBoardTestHooks && typeof globalThis.__todoBoardTestHooks === "object"
      ? globalThis.__todoBoardTestHooks
      : {};
  globalThis.__todoBoardTestHooks = Object.freeze({
    ...existingHooks,
    runStressBenchmark
  });
}

export { getSaveController, runStressBenchmark, setup };

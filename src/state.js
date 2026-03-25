import { COLUMN_SORT_MODES, DEFAULT_COLUMNS, DEFAULT_COLUMN_SORT_MODE, STORAGE_KEY, VERSION } from "./constants.js";
import { sortSingleColumn } from "./sort.js";

const VALID_COLUMN_SORT_MODES = new Set(COLUMN_SORT_MODES);

function normalizeTaskEntry(taskId, task) {
  if (!task || typeof task !== "object" || Array.isArray(task)) {
    return null;
  }

  const normalized = { ...task };
  normalized.id = taskId;
  return normalized;
}

function applyPersistedColumnSortModes(state) {
  const modes = state?.meta?.columnSortModes;
  if (!modes || typeof modes !== "object") {
    return state;
  }

  let next = state;
  for (const col of state.columns || []) {
    const colId = col?.id;
    const mode = colId ? modes[colId] : null;
    if (!VALID_COLUMN_SORT_MODES.has(mode)) {
      continue;
    }
    next = sortSingleColumn(next, colId, mode);
  }

  return next;
}

function nowIso(now = new Date()) {
  return now.toISOString();
}

export function createDefaultState(now = new Date()) {
  const ts = nowIso(now);
  const columns = DEFAULT_COLUMNS.map((c) => ({
    id: c.id,
    name: c.name,
    createdAt: ts,
    updatedAt: ts
  }));

  const columnTaskIds = {};
  for (const col of columns) {
    columnTaskIds[col.id] = [];
  }

  return {
    version: VERSION,
    columns,
    tasks: {},
    columnTaskIds,
    meta: {
      lastUpdatedAt: ts,
      columnSortModes: {}
    }
  };
}

export function parseState(raw) {
  return JSON.parse(raw);
}

export function saveState(state, storage = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function migrateState(state) {
  if (!state || typeof state !== "object") {
    throw new Error("invalid state");
  }
  if (state.version === VERSION) {
    return state;
  }
  throw new Error("unsupported state version");
}

function normalizeStateShape(state) {
  const next = {
    version: state?.version,
    columns: Array.isArray(state?.columns) ? state.columns : [],
    tasks:
      state && typeof state.tasks === "object" && state.tasks !== null && !Array.isArray(state.tasks)
        ? state.tasks
        : {},
    columnTaskIds:
      state && typeof state.columnTaskIds === "object" && state.columnTaskIds !== null && !Array.isArray(state.columnTaskIds)
        ? state.columnTaskIds
        : {},
    meta: state && typeof state.meta === "object" && state.meta !== null && !Array.isArray(state.meta) ? state.meta : {}
  };
  return next;
}

export function repairStateConsistency(state) {
  const next = structuredClone(state);
  const normalizedColumns = Array.isArray(next.columns)
    ? next.columns.filter((col) => col && typeof col.id === "string" && col.id && typeof col.name === "string")
    : [];
  next.columns =
    normalizedColumns.length > 0
      ? normalizedColumns
      : DEFAULT_COLUMNS.map((col) => ({
          id: col.id,
          name: col.name,
          createdAt: "",
          updatedAt: ""
        }));

  const validColumnIds = new Set(next.columns.map((c) => c.id));

  if (!next.meta || typeof next.meta !== "object") {
    next.meta = {};
  }

  const normalizedTasks = {};
  for (const [taskId, task] of Object.entries(next.tasks || {})) {
    const normalizedTask = normalizeTaskEntry(taskId, task);
    if (normalizedTask) {
      normalizedTasks[taskId] = normalizedTask;
    }
  }
  next.tasks = normalizedTasks;

  const rawColumnSortModes =
    next.meta.columnSortModes && typeof next.meta.columnSortModes === "object" ? next.meta.columnSortModes : {};
  const normalizedColumnSortModes = {};
  for (const colId of validColumnIds) {
    if (!Object.hasOwn(rawColumnSortModes, colId)) {
      continue;
    }
    const mode = rawColumnSortModes[colId];
    normalizedColumnSortModes[colId] = VALID_COLUMN_SORT_MODES.has(mode) ? mode : DEFAULT_COLUMN_SORT_MODE;
  }
  next.meta.columnSortModes = normalizedColumnSortModes;

  for (const columnId of Object.keys(next.columnTaskIds)) {
    if (!validColumnIds.has(columnId)) {
      delete next.columnTaskIds[columnId];
    }
  }

  for (const colId of validColumnIds) {
    if (!Array.isArray(next.columnTaskIds[colId])) {
      next.columnTaskIds[colId] = [];
    }
  }

  const seen = new Set();
  for (const colId of Object.keys(next.columnTaskIds)) {
    next.columnTaskIds[colId] = next.columnTaskIds[colId].filter((taskId) => {
      if (!next.tasks[taskId]) {
        return false;
      }
      if (seen.has(taskId)) {
        return false;
      }
      seen.add(taskId);
      return true;
    });
  }

  const firstColumnId = next.columns[0]?.id;
  if (firstColumnId) {
    const orphanEntries = Object.values(next.tasks)
      .map((task, index) => ({ task, index }))
      .filter(({ task }) => !seen.has(task.id))
      .sort((a, b) => {
        if (a.task.updatedAt === b.task.updatedAt) {
          return a.index - b.index;
        }
        return a.task.updatedAt < b.task.updatedAt ? 1 : -1;
      });
    for (const { task } of orphanEntries) {
      next.columnTaskIds[firstColumnId].push(task.id);
      seen.add(task.id);
    }
  }

  for (const colId of Object.keys(next.columnTaskIds)) {
    for (const taskId of next.columnTaskIds[colId]) {
      next.tasks[taskId].statusColumnId = colId;
    }
  }

  return applyPersistedColumnSortModes(next);
}

export function parseImportedState(raw) {
  const parsed = parseState(raw);
  const migrated = migrateState(parsed);
  const normalized = normalizeStateShape(migrated);
  return repairStateConsistency(normalized);
}

export function loadState(storage = localStorage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) {
    const state = createDefaultState();
    saveState(state, storage);
    return { state, recovery: null };
  }

  try {
    const repaired = parseImportedState(raw);
    saveState(repaired, storage);
    return { state: repaired, recovery: null };
  } catch {
    let reason = "parse_failure";
    try {
      const parsed = parseState(raw);
      try {
        migrateState(parsed);
        reason = "parse_failure";
      } catch {
        reason = "migration_failure";
      }
    } catch {
      reason = "parse_failure";
    }
    return {
      state: createDefaultState(),
      recovery: {
        reason,
        raw
      }
    };
  }
}

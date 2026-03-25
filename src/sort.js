const PRIORITY_WEIGHT = {
  high: 3,
  medium: 2,
  low: 1
};

function parseTime(value) {
  if (!value) return 0;
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
}

function compareByPriority(taskA, taskB) {
  const wa = PRIORITY_WEIGHT[taskA?.priority] || 0;
  const wb = PRIORITY_WEIGHT[taskB?.priority] || 0;
  if (wa !== wb) return wb - wa;
  return parseTime(taskB?.createdAt) - parseTime(taskA?.createdAt);
}

function compareByCreatedAt(taskA, taskB) {
  return parseTime(taskB?.createdAt) - parseTime(taskA?.createdAt);
}

function parseDueDate(value) {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

function compareByDueDate(taskA, taskB) {
  const dueA = parseDueDate(taskA?.dueDate);
  const dueB = parseDueDate(taskB?.dueDate);
  const hasDueA = dueA !== null;
  const hasDueB = dueB !== null;

  if (hasDueA && hasDueB && dueA !== dueB) {
    return dueA - dueB;
  }
  if (hasDueA !== hasDueB) {
    return hasDueA ? -1 : 1;
  }
  return compareByCreatedAt(taskA, taskB);
}

export function sortAllColumns(state, mode) {
  if (mode !== "priority" && mode !== "createdAt") {
    return state;
  }

  const next = structuredClone(state);
  const comparator = mode === "priority" ? compareByPriority : compareByCreatedAt;

  for (const col of next.columns) {
    const ids = Array.isArray(next.columnTaskIds[col.id]) ? next.columnTaskIds[col.id] : [];
    next.columnTaskIds[col.id] = [...ids]
      .filter((id) => Boolean(next.tasks[id]))
      .sort((a, b) => comparator(next.tasks[a], next.tasks[b]));
  }

  return next;
}

export function sortSingleColumn(state, columnId, mode) {
  if (mode !== "priority" && mode !== "createdAt" && mode !== "dueDate") {
    return state;
  }

  if (!columnId || !Array.isArray(state?.columnTaskIds?.[columnId])) {
    return state;
  }

  const next = structuredClone(state);
  const comparator = mode === "priority"
    ? compareByPriority
    : mode === "dueDate"
      ? compareByDueDate
      : compareByCreatedAt;
  const ids = Array.isArray(next.columnTaskIds[columnId]) ? next.columnTaskIds[columnId] : [];

  next.columnTaskIds[columnId] = [...ids]
    .filter((id) => Boolean(next.tasks[id]))
    .sort((a, b) => comparator(next.tasks[a], next.tasks[b]));

  return next;
}

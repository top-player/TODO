function randomPart() {
  return Math.random().toString(36).slice(2, 8);
}

export function createColumnId() {
  return `col_${Date.now()}_${randomPart()}`;
}

export function createTaskId() {
  return `task_${Date.now()}_${randomPart()}`;
}

export function ensureUniqueId(idFactory, exists) {
  let id = idFactory();
  while (exists(id)) {
    id = idFactory();
  }
  return id;
}

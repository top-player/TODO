import { moveTask } from "./dnd.js";

export function moveTaskToColumnTail(state, taskId, targetColId) {
  let fromCol = null;
  let fromIndex = -1;

  for (const [colId, ids] of Object.entries(state.columnTaskIds)) {
    const idx = ids.indexOf(taskId);
    if (idx >= 0) {
      fromCol = colId;
      fromIndex = idx;
      break;
    }
  }

  if (!fromCol) return state;

  return moveTask(state, {
    fromCol,
    toCol: targetColId,
    fromIndex,
    toIndex: null
  });
}

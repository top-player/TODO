import { DEFAULT_FILTERS } from "./constants.js";
import { getDueStatus } from "./utils/date.js";

export function getDefaultFilters() {
  return { ...DEFAULT_FILTERS };
}

export function filterTasks(tasks, criteria, today) {
  const q = (criteria.keyword || "").trim().toLowerCase();
  return tasks.filter((task) => {
    const title = String(task.title || "").toLowerCase();
    const description = String(task.description || "").toLowerCase();
    const passKeyword = q === "" || title.includes(q) || description.includes(q);
    const passPriority = criteria.priority === "all" || task.priority === criteria.priority;
    const passDue = criteria.dueStatus === "all" || getDueStatus(task.dueDate, today) === criteria.dueStatus;
    return passKeyword && passPriority && passDue;
  });
}

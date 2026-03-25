export const STORAGE_KEY = "todo_board_v1";
export const VERSION = 1;

export const DEFAULT_COLUMNS = [
  { id: "col_todo", name: "待办" },
  { id: "col_doing", name: "进行中" },
  { id: "col_done", name: "已完成" }
];

export const PRIORITIES = ["low", "medium", "high"];
export const DUE_STATUS = ["all", "none", "overdue", "today", "upcoming"];
export const COLUMN_SORT_MODES = ["priority", "createdAt", "dueDate"];
export const DEFAULT_COLUMN_SORT_MODE = "createdAt";

export const DEFAULT_FILTERS = {
  priority: "all",
  dueStatus: "all",
  keyword: ""
};

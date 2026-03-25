import { COLUMN_SORT_MODES, DEFAULT_FILTERS } from "./constants.js";

const PRIORITY_LABELS = {
  high: "高",
  medium: "中",
  low: "低"
};

const DATE_TIME_ZH_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit"
});

function esc(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escAttr(value) {
  return esc(value);
}

function normalizePriority(priority) {
  return Object.hasOwn(PRIORITY_LABELS, priority) ? priority : "medium";
}

function formatDateTimeZh(value) {
  if (!value) return "未知";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未知";
  return DATE_TIME_ZH_FORMATTER.format(date).replaceAll("/", "-");
}

function formatDueDateZh(value) {
  if (!value) return "无截止日期";
  const normalized = String(value).replace("T", " ");
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) {
    const [datePart] = String(value).split("T");
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datePart || "").trim());
    if (!dateMatch) return "无截止日期";
    const [, y, m, d] = dateMatch;
    return `${y}年${m}月${d}日`;
  }
  return DATE_TIME_ZH_FORMATTER.format(dt).replaceAll("/", "-");
}

function cardHtml(task, columnId, index, columnName, isExpanded) {
  const priorityKey = normalizePriority(task.priority);
  const priorityLabel = PRIORITY_LABELS[priorityKey];
  const safeTaskId = escAttr(task.id);
  const safeColumnId = escAttr(columnId);
  const detailsId = `card-details-${safeTaskId}`;
  const priorityClass = `priority-${escAttr(priorityKey)}`;
  const dueDateLabel = esc(formatDueDateZh(task.dueDate));
  const descriptionLabel = esc(task.description || "（无）");
  const columnNameLabel = esc(columnName);
  const createdAtLabel = esc(formatDateTimeZh(task.createdAt));
  const updatedAtLabel = esc(formatDateTimeZh(task.updatedAt));
  return `
    <article class="card card-enter ${isExpanded ? "expanded" : ""}" style="--card-stagger:${index};" draggable="true" data-task-id="${safeTaskId}" data-column-id="${safeColumnId}" data-index="${index}">
      <header class="card-title">${esc(task.title)}</header>
      <div class="card-meta">
        <span class="badge ${priorityClass}">${priorityLabel}</span>
        <span class="date">${dueDateLabel}</span>
      </div>
      <div class="card-details" id="${detailsId}" aria-hidden="${isExpanded ? "false" : "true"}">
        <div class="detail-row"><span>描述</span><p>${descriptionLabel}</p></div>
        <div class="detail-row"><span>优先级</span><strong>${priorityLabel}</strong></div>
        <div class="detail-row"><span>截止日期</span><strong>${dueDateLabel}</strong></div>
        <div class="detail-row"><span>所在列</span><strong>${columnNameLabel}</strong></div>
        <div class="detail-row"><span>创建时间</span><strong>${createdAtLabel}</strong></div>
        <div class="detail-row"><span>更新时间</span><strong>${updatedAtLabel}</strong></div>
      </div>
      <div class="card-actions">
        <button type="button" data-action="toggle-details" data-task-id="${safeTaskId}" aria-expanded="${isExpanded ? "true" : "false"}" aria-controls="${detailsId}">${isExpanded ? "收起详情" : "展开详情"}</button>
        <button type="button" data-action="edit-task" data-task-id="${safeTaskId}">编辑</button>
        <button type="button" data-action="delete-task" data-task-id="${safeTaskId}">删除</button>
        <button type="button" data-action="move-task" data-task-id="${safeTaskId}">移动</button>
      </div>
    </article>
  `;
}

function columnHtml(col, taskIds, tasks, expandedTaskIds) {
  const cards = taskIds
    .map((id, index) => tasks[id])
    .filter(Boolean)
    .map((task, index) => cardHtml(task, col.id, index, col.name, expandedTaskIds.has(task.id)))
    .join("");

  return `
    <section class="column" data-drop-col="${escAttr(col.id)}">
      <header class="column-header">
        <h2>${esc(col.name)} <span class="col-count">(${taskIds.length})</span></h2>
        <div class="column-actions">
          <select data-action="sort-col" data-col-id="${escAttr(col.id)}" class="col-sort-select" aria-label="列内排序">
            <option value="">排序</option>
            <option value="priority" ${col.selectedSortMode === "priority" ? "selected" : ""}>按优先级</option>
            <option value="createdAt" ${col.selectedSortMode === "createdAt" ? "selected" : ""}>按创建时间</option>
            <option value="dueDate" ${col.selectedSortMode === "dueDate" ? "selected" : ""}>按截止日期</option>
          </select>
          <button type="button" data-action="rename-col" data-col-id="${escAttr(col.id)}">重命名</button>
          <button type="button" data-action="delete-col" data-col-id="${escAttr(col.id)}">删除</button>
        </div>
      </header>
      <div class="column-body">${cards}</div>
    </section>
  `;
}

function resolveColumnSortMode(state, colId) {
  const mode = state?.meta?.columnSortModes?.[colId];
  if (COLUMN_SORT_MODES.includes(mode)) {
    return mode;
  }
  return "";
}

export function renderBoardHtml(state, visibleTaskIds, filters = DEFAULT_FILTERS, expandedTaskIds = new Set()) {
  const visibleSet = new Set(visibleTaskIds);
  const totalTaskCount = Object.keys(state.tasks || {}).length;
  const visibleTaskCount = visibleTaskIds.filter((id) => Boolean(state.tasks?.[id])).length;
  const emptyHint = totalTaskCount === 0
    ? '<div class="empty-board-hint">暂无任务，先点击“新建任务”开始安排今天吧！</div>'
    : visibleTaskCount === 0
      ? '<div class="empty-board-hint">筛选条件无结果，请调整筛选条件后重试。</div>'
      : "";
  const colHtml = state.columns
    .map((col) => {
      const ids = (state.columnTaskIds[col.id] || []).filter((id) => visibleSet.has(id));
      const selectedSortMode = resolveColumnSortMode(state, col.id);
      const colWithSortMode = { ...col, selectedSortMode };
      return columnHtml(colWithSortMode, ids, state.tasks, expandedTaskIds);
    })
    .join("");

  return `
    <div class="app-shell">
      <header class="toolbar">
        <h1>TODO Board</h1>
        <div class="toolbar-actions">
          <button type="button" data-action="new-task">新建任务</button>
          <button type="button" data-action="new-col">新增列</button>
          <button type="button" data-action="export-file">导出文件</button>
          <button type="button" data-action="import-file">导入文件</button>
          <input data-role="search" type="search" placeholder="搜索标题/描述" value="${esc(filters.keyword || "")}" />
          <select data-role="priority-filter">
            <option value="all" ${filters.priority === "all" ? "selected" : ""}>全部优先级</option>
            <option value="high" ${filters.priority === "high" ? "selected" : ""}>高</option>
            <option value="medium" ${filters.priority === "medium" ? "selected" : ""}>中</option>
            <option value="low" ${filters.priority === "low" ? "selected" : ""}>低</option>
          </select>
          <select data-role="due-filter">
            <option value="all" ${filters.dueStatus === "all" ? "selected" : ""}>全部日期</option>
            <option value="overdue" ${filters.dueStatus === "overdue" ? "selected" : ""}>已逾期</option>
            <option value="today" ${filters.dueStatus === "today" ? "selected" : ""}>今天</option>
            <option value="upcoming" ${filters.dueStatus === "upcoming" ? "selected" : ""}>即将到期</option>
            <option value="none" ${filters.dueStatus === "none" ? "selected" : ""}>无截止日期</option>
          </select>
        </div>
      </header>
      ${emptyHint}
      <main class="board">${colHtml}</main>
      <div id="toast-root"></div>
      <input id="import-file-input" type="file" accept="application/json" hidden />
    </div>
  `;
}

export function renderApp(root, state, visibleTaskIds, filters, expandedTaskIds) {
  root.innerHTML = renderBoardHtml(state, visibleTaskIds, filters, expandedTaskIds);
}

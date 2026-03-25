import { isValidDueDateTime } from "./utils/date.js";

export function validateTaskTitle(title) {
  const t = String(title ?? "").trim();
  if (t.length < 1) return { ok: false, message: "标题不能为空" };
  if (t.length > 120) return { ok: false, message: "标题最多 120 字" };
  return { ok: true, value: t };
}

export function validateColumnName(name, columns, selfId = null) {
  const n = String(name ?? "").trim();
  if (n.length < 1) return { ok: false, message: "列名不能为空" };
  if (n.length > 30) return { ok: false, message: "列名最多 30 字" };
  const lower = n.toLowerCase();
  const duplicated = columns.some((c) => c.id !== selfId && c.name.toLowerCase() === lower);
  if (duplicated) return { ok: false, message: "列名已存在" };
  return { ok: true, value: n };
}

export function validateDueDate(value) {
  if (!value) return { ok: true, value: null };
  if (!isValidDueDateTime(value)) return { ok: false, message: "截止日期格式无效" };
  return { ok: true, value };
}

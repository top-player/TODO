export function isValidYmd(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidDueDateTime(value) {
  if (!value) return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return false;
  }
  const [datePart, timePart] = value.split("T");
  if (!isValidYmd(datePart)) {
    return false;
  }
  const [hh, mm] = timePart.split(":").map(Number);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) {
    return false;
  }
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function todayYmd() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDueStatus(dueDate, today = todayYmd()) {
  if (!dueDate) return "none";
  let day = dueDate;
  if (isValidDueDateTime(dueDate)) {
    day = dueDate.slice(0, 10);
  } else if (!isValidYmd(dueDate)) {
    return "none";
  }
  if (day < today) return "overdue";
  if (day === today) return "today";
  return "upcoming";
}

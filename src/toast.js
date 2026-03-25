export function createToast(root) {
  const host = root.querySelector("#toast-root");
  return {
    show(message, type = "info") {
      if (!host) return;
      host.innerHTML = `<div class="toast toast-${type}">${message}</div>`;
      setTimeout(() => {
        if (host.textContent === message) {
          host.innerHTML = "";
        }
      }, 1800);
    }
  };
}

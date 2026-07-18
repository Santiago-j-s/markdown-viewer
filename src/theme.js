/** @typedef {"light" | "dark"} Theme */

const storageKey = "markdown-theme";
const root = document.documentElement;
const toggle = document.querySelector("#theme-toggle");
const preferredDark = matchMedia("(prefers-color-scheme: dark)").matches;

export let currentTheme = /** @type {Theme | null} */ (localStorage.getItem(storageKey))
  || (preferredDark ? "dark" : "light");

/** @type {() => void | Promise<void>} */
let notifyChange = () => {};

root.dataset.theme = currentTheme;

toggle.addEventListener("click", async () => {
  currentTheme = currentTheme === "dark" ? "light" : "dark";
  root.dataset.theme = currentTheme;
  localStorage.setItem(storageKey, currentTheme);
  await notifyChange();
});

/**
 * @param {() => void | Promise<void>} callback
 */
export function onThemeChange(callback) {
  notifyChange = callback;
}

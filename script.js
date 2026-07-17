const defaultDocumentPath = "document.md";

const [
  { Marked },
  { default: DOMPurify },
  { bundledLanguages, getSingletonHighlighter },
  { fromShikiTheme, renderMermaidSVG },
  documentPaths,
] = await Promise.all([
  import("https://cdn.jsdelivr.net/npm/marked@16.1.1/+esm"),
  import("https://cdn.jsdelivr.net/npm/dompurify@3.2.6/+esm"),
  import("https://cdn.jsdelivr.net/npm/shiki@3.19.0/+esm"),
  import("https://cdn.jsdelivr.net/npm/beautiful-mermaid@1.1.3/+esm"),
  fetch("/api/documents", { cache: "no-store" }).then(async (response) => {
    if (!response.ok) throw new Error(`Could not list documents (${response.status})`);
    return response.json();
  }),
]);
const availableDocumentPaths = new Set(documentPaths);
const minorTitleWords = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with"]);

function humanizePathSegment(segment) {
  const words = segment.replace(/\.md$/i, "").split(/[-_]+/);
  return words.map((word, wordIndex) => {
    const isEdgeWord = wordIndex === 0 || wordIndex === words.length - 1;
    if (!isEdgeWord && minorTitleWords.has(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}

const documentIndex = new Map();

for (const path of documentPaths) {
  const verticalIndex = path.match(/^pages\/([^/]+)\/README\.md$/i);
  const segments = path === defaultDocumentPath
    ? [{ key: path, label: "Home" }]
    : verticalIndex
      ? [
          { key: "pages", label: "Pages" },
          { key: verticalIndex[1], label: humanizePathSegment(verticalIndex[1]) },
        ]
      : path.split("/").map((segment) => ({
          key: segment,
          label: humanizePathSegment(segment),
        }));

  let children = documentIndex;
  let node;
  for (const [segmentIndex, segment] of segments.entries()) {
    node = children.get(segment.key);
    if (!node) {
      node = { label: segment.label, children: new Map() };
      children.set(segment.key, node);
    }
    if (segmentIndex === 1 && segments[0].key === "pages") node.isVertical = true;
    children = node.children;
  }
  if (verticalIndex) node.overviewPath = path;
  else node.path = path;
}

const root = document.documentElement;
const page = document.querySelector(".page");
const output = document.querySelector("#document");
const status = document.querySelector(".status");
const progress = document.querySelector(".progress");
const themeToggle = document.querySelector("#theme-toggle");
const navigationToggle = document.querySelector("#navigation-toggle");
const navigationClose = document.querySelector("#navigation-close");
const navigationScrim = document.querySelector("#navigation-scrim");
const documentIndexContainer = document.querySelector("#document-index");
const preferredDark = matchMedia("(prefers-color-scheme: dark)").matches;
const preferredReducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let theme = localStorage.getItem("markdown-theme") || (preferredDark ? "dark" : "light");
let highlighter;
let source = "";
let selectedDocumentPath;
let documentRequest = 0;
let renderVersion = 0;
let activeViewTransition;
const documentLinkByPath = new Map();

root.dataset.theme = theme;

async function renderDocument() {
  const currentRender = ++renderVersion;
  const renderingSource = source;

  try {
    highlighter ||= await getSingletonHighlighter({
      themes: ["github-light", "github-dark"],
      langs: [],
    });

    const diagrams = new Map();
    const marked = new Marked({
      async: true,
      gfm: true,
      breaks: false,
      walkTokens: async (token) => {
        if (token.type !== "code" || token.lang?.toLowerCase() === "mermaid") return;

        const requestedLanguage = token.lang?.split(/\s+/)[0].toLowerCase() || "text";
        let language = requestedLanguage;

        try {
          if (requestedLanguage !== "text" && bundledLanguages[requestedLanguage]) {
            await highlighter.loadLanguage(requestedLanguage);
          } else if (requestedLanguage !== "text") {
            language = "text";
          }

          token.highlighted = highlighter.codeToHtml(token.text, {
            lang: language,
            theme: theme === "dark" ? "github-dark" : "github-light",
          });
        } catch {
          token.highlighted = highlighter.codeToHtml(token.text, {
            lang: "text",
            theme: theme === "dark" ? "github-dark" : "github-light",
          });
        }
      },
      renderer: {
        code(token) {
          const language = token.lang?.split(/\s+/)[0].toLowerCase() || "text";

          if (language === "mermaid") {
            const id = `diagram-${diagrams.size}`;
            diagrams.set(id, token.text);
            return `<figure class="diagram" id="${id}" aria-label="Mermaid diagram"><span class="status">Rendering diagram</span></figure>`;
          }

          return `<div class="code-frame" data-language="${language}">
            <div class="code-head"><span>${language}</span><button class="copy-button" type="button">Copy</button></div>
            ${token.highlighted}
          </div>`;
        },
      },
    });

    const html = await marked.parse(renderingSource);
    if (currentRender !== renderVersion) return;

    output.innerHTML = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target"],
    });

    output.querySelectorAll("table").forEach((table) => {
      const wrapper = document.createElement("div");
      wrapper.className = "table-wrap";
      table.before(wrapper);
      wrapper.append(table);
    });

    output.querySelectorAll("a[href^='http']").forEach((link) => {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });

    const diagramTheme = fromShikiTheme(
      highlighter.getTheme(theme === "dark" ? "github-dark" : "github-light")
    );

    for (const [id, diagramSource] of diagrams) {
      const container = document.getElementById(id);
      if (!container) continue;

      try {
        const svg = renderMermaidSVG(diagramSource, {
          ...diagramTheme,
          bg: "var(--diagram-bg)",
          fg: "var(--diagram-fg)",
          line: "var(--diagram-line)",
          accent: "var(--diagram-accent)",
          muted: "var(--diagram-muted)",
          surface: "var(--diagram-surface)",
          border: "var(--diagram-border)",
          font: "Instrument Sans",
          transparent: true,
          padding: 24,
          thoroughness: 5,
        });

        // Remove embedded Google Fonts imports until the renderer supports disabling them.
        // https://github.com/lukilabs/beautiful-mermaid/issues/18
        const svgWithoutFontImports = svg.replace(/@import url\('[^']+'\);\s*/g, "");
        container.innerHTML = DOMPurify.sanitize(svgWithoutFontImports, {
          USE_PROFILES: { svg: true, svgFilters: true },
          ADD_TAGS: ["style"],
        });
      } catch (error) {
        const errorState = document.createElement("pre");
        errorState.className = "diagram-error";
        errorState.textContent = error.message;
        container.replaceChildren(errorState);
      }
    }

    output.querySelectorAll(".copy-button").forEach((button) => {
      button.addEventListener("click", async () => {
        const code = button.closest(".code-frame").querySelector("code").textContent;
        await navigator.clipboard.writeText(code);
        button.textContent = "Copied";
        setTimeout(() => { button.textContent = "Copy"; }, 1400);
      });
    });

    status.textContent = `${Math.max(1, Math.round(renderingSource.split(/\s+/).length / 220))} min read`;
    root.dataset.ready = "";
    page.classList.add("ready");
  } catch (error) {
    const errorState = document.createElement("div");
    errorState.className = "error-state";
    errorState.textContent = `Could not render this document.\n\n${error.message}`;
    output.replaceChildren(errorState);
    root.dataset.ready = "";
    page.classList.add("ready");
    status.textContent = "Render failed";
    console.error(error);
  }
}

function setNavigationOpen(open) {
  if (open) root.dataset.navigation = "open";
  else delete root.dataset.navigation;

  navigationToggle.ariaExpanded = String(open);
  navigationToggle.ariaLabel = open ? "Close document navigation" : "Open document navigation";
}

function displayDocumentError(message, statusText) {
  ++renderVersion;
  const errorState = document.createElement("div");
  errorState.className = "error-state";
  errorState.textContent = message;
  output.replaceChildren(errorState);
  status.textContent = statusText;
  root.dataset.ready = "";
  page.classList.add("ready");
}

async function updateDocumentView(update) {
  const canTransition = selectedDocumentPath
    && document.startViewTransition
    && !preferredReducedMotion.matches;

  if (!canTransition) {
    await update();
    return;
  }

  delete root.dataset.documentTransition;
  if (scrollY > 1) root.dataset.documentTransition = "viewport";

  const transition = document.startViewTransition(update);
  activeViewTransition = transition;
  const clearTransitionMode = () => {
    if (activeViewTransition !== transition) return;
    activeViewTransition = undefined;
    delete root.dataset.documentTransition;
  };
  transition.finished.then(clearTransitionMode, clearTransitionMode);
  await transition.updateCallbackDone;
}

function syncDocumentIndex(path) {
  documentIndexContainer.querySelector('[aria-current="page"]')?.removeAttribute("aria-current");
  const currentLink = documentLinkByPath.get(path);
  currentLink?.setAttribute("aria-current", "page");

  const currentVertical = currentLink?.closest(".document-vertical");
  for (const vertical of documentIndexContainer.querySelectorAll(".document-vertical")) {
    setVerticalExpanded(vertical, vertical === currentVertical);
  }
}

function updateDocumentURL(path, mode) {
  if (mode === "none") return;

  const url = new URL(location.href);
  if (path === defaultDocumentPath) url.searchParams.delete("doc");
  else url.searchParams.set("doc", path);
  history[mode === "replace" ? "replaceState" : "pushState"]({}, "", url);
}

function documentTitle(path) {
  if (path === defaultDocumentPath) return "Markdown Reader";

  const filename = path.split("/").at(-1).replace(/\.md$/i, "");
  return filename
    .split(/[-_]+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

async function navigateToDocument(path, {
  focusDocument = false,
  historyMode = "push",
  scroll = true,
} = {}) {
  const currentRequest = ++documentRequest;
  updateDocumentURL(path, historyMode);

  if (!availableDocumentPaths.has(path)) {
    await updateDocumentView(() => {
      selectedDocumentPath = undefined;
      document.title = "Document not found · Markdown Reader";
      syncDocumentIndex();
      displayDocumentError(`Document not found.\n\n${path}`, "Not found");
      setNavigationOpen(false);
    });
    return;
  }

  if (!selectedDocumentPath) status.textContent = "Loading";

  try {
    const response = await fetch(`/api/document?path=${encodeURIComponent(path)}`, {
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Could not load document (${response.status})`);

    const markdown = await response.text();
    if (currentRequest !== documentRequest) return;

    await updateDocumentView(async () => {
      if (currentRequest !== documentRequest) return;

      source = markdown.trim();
      selectedDocumentPath = path;
      document.title = path === defaultDocumentPath
        ? "Markdown Reader"
        : `${documentTitle(path)} · Markdown Reader`;
      syncDocumentIndex(path);
      await renderDocument();

      if (currentRequest !== documentRequest) return;
      const renderedHeading = output.querySelector("h1")?.textContent.trim();
      if (path !== defaultDocumentPath && renderedHeading) {
        document.title = `${renderedHeading} · Markdown Reader`;
      }
      if (scroll) scrollTo({ top: 0, behavior: "instant" });
      setNavigationOpen(false);
    });

    if (currentRequest !== documentRequest) return;
    if (focusDocument) output.focus({ preventScroll: true });
  } catch (error) {
    if (currentRequest !== documentRequest) return;
    await updateDocumentView(() => {
      selectedDocumentPath = undefined;
      syncDocumentIndex();
      displayDocumentError(`Could not load this document.\n\n${error.message}`, "Load failed");
      setNavigationOpen(false);
    });
    console.error(error);
  }
}

function setVerticalExpanded(vertical, expanded) {
  const toggle = vertical.querySelector(":scope > .document-vertical-heading");
  const list = vertical.querySelector(":scope > .document-list");
  toggle.ariaExpanded = String(expanded);
  list.hidden = !expanded;
}

let verticalId = 0;

function renderDocumentList(nodes, depth = 0) {
  const list = document.createElement("ul");
  list.className = "document-list";

  for (const node of nodes.values()) {
    const item = document.createElement("li");
    const hasChildren = node.children.size > 0;
    item.className = node.isVertical
      ? "document-group-item document-vertical"
      : hasChildren ? "document-group-item" : "document-item";

    if (node.isVertical) {
      const heading = document.createElement("button");
      heading.className = "document-vertical-heading";
      heading.type = "button";
      heading.dataset.verticalLabel = node.label;

      const listId = `document-vertical-${++verticalId}`;
      heading.setAttribute("aria-controls", listId);
      heading.innerHTML = '<span class="document-vertical-title"></span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4.5 6 3.5 3.5L11.5 6"/></svg>';
      heading.querySelector(".document-vertical-title").textContent = node.label;

      const childList = renderDocumentList(node.children, depth + 1);
      childList.id = listId;

      if (node.overviewPath) {
        const overviewItem = document.createElement("li");
        const overviewLink = document.createElement("a");
        const url = new URL(location.href);
        url.searchParams.set("doc", node.overviewPath);
        overviewItem.className = "document-item";
        overviewLink.className = "document-link";
        overviewLink.textContent = "Overview";
        overviewLink.href = url;
        overviewLink.dataset.documentPath = node.overviewPath;
        documentLinkByPath.set(node.overviewPath, overviewLink);
        overviewItem.append(overviewLink);
        childList.prepend(overviewItem);
      }

      item.append(heading, childList);
      setVerticalExpanded(item, false);
    } else {
      const label = node.path ? document.createElement("a") : document.createElement("span");
      label.className = hasChildren ? "document-group" : "document-link";
      label.textContent = node.label;

      if (node.path) {
        const url = new URL(location.href);
        if (node.path === defaultDocumentPath) url.searchParams.delete("doc");
        else url.searchParams.set("doc", node.path);
        label.href = url;
        label.dataset.documentPath = node.path;
        label.classList.add("document-link");
        documentLinkByPath.set(node.path, label);
      }

      item.append(label);
      if (hasChildren) item.append(renderDocumentList(node.children, depth + 1));
    }
    list.append(item);
  }

  if (depth > 0) list.classList.add("document-list-nested");
  return list;
}

documentIndexContainer.append(renderDocumentList(documentIndex));
documentIndexContainer.addEventListener("click", (event) => {
  const toggle = event.target.closest(".document-vertical-heading");
  if (toggle) {
    const vertical = toggle.closest(".document-vertical");
    setVerticalExpanded(vertical, toggle.ariaExpanded !== "true");
    return;
  }

  const link = event.target.closest("a[data-document-path]");
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  event.preventDefault();
  void navigateToDocument(link.dataset.documentPath, { focusDocument: true });
});

themeToggle.addEventListener("click", async () => {
  theme = theme === "dark" ? "light" : "dark";
  root.dataset.theme = theme;
  localStorage.setItem("markdown-theme", theme);
  if (selectedDocumentPath) await renderDocument();
});

navigationToggle.addEventListener("click", () => {
  setNavigationOpen(root.dataset.navigation !== "open");
});
navigationClose.addEventListener("click", () => setNavigationOpen(false));
navigationScrim.addEventListener("click", () => setNavigationOpen(false));

addEventListener("keydown", (event) => {
  if (event.key === "Escape" && root.dataset.navigation === "open") {
    setNavigationOpen(false);
    navigationToggle.focus();
  }
});

addEventListener("popstate", () => {
  const path = new URL(location.href).searchParams.get("doc") || defaultDocumentPath;
  void navigateToDocument(path, { historyMode: "none" });
});

addEventListener("scroll", () => {
  const scrollable = document.documentElement.scrollHeight - innerHeight;
  const ratio = scrollable > 0 ? scrollY / scrollable : 0;
  progress.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio))})`;
}, { passive: true });

const initialDocumentPath = new URL(location.href).searchParams.get("doc") || defaultDocumentPath;
await navigateToDocument(initialDocumentPath, { historyMode: "none", scroll: false });

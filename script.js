const defaultDocumentPath = "document.md";

const [
  { Marked },
  { default: DOMPurify },
  { bundledLanguages, getSingletonHighlighter },
  { fromShikiTheme, renderMermaidSVG },
  { FileTree },
  documentPaths,
] = await Promise.all([
  import("https://cdn.jsdelivr.net/npm/marked@16.1.1/+esm"),
  import("https://cdn.jsdelivr.net/npm/dompurify@3.2.6/+esm"),
  import("https://cdn.jsdelivr.net/npm/shiki@3.19.0/+esm"),
  import("https://cdn.jsdelivr.net/npm/beautiful-mermaid@1.1.3/+esm"),
  import("https://cdn.jsdelivr.net/npm/@pierre/trees@1.0.0-beta.5/+esm"),
  fetch("/api/documents", { cache: "no-store" }).then(async (response) => {
    if (!response.ok) throw new Error(`Could not list documents (${response.status})`);
    return response.json();
  }),
]);
const availableDocumentPaths = new Set(documentPaths);
const navigationPathByDocumentPath = new Map();
const documentPathByNavigationPath = new Map();
const minorTitleWords = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with"]);

function humanizePathSegment(segment) {
  const words = segment.replace(/\.md$/i, "").split(/[-_]+/);
  return words.map((word, wordIndex) => {
    const isEdgeWord = wordIndex === 0 || wordIndex === words.length - 1;
    if (!isEdgeWord && minorTitleWords.has(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}

const navigationPathSet = new Set();

for (const path of documentPaths) {
  const verticalIndex = path.match(/^pages\/([^/]+)\/README\.md$/i);
  if (verticalIndex) {
    const navigationPath = `Pages/${humanizePathSegment(verticalIndex[1])}/`;
    navigationPathByDocumentPath.set(path, navigationPath);
    documentPathByNavigationPath.set(navigationPath, path);
    navigationPathSet.add(navigationPath);
    continue;
  }

  const segments = path === defaultDocumentPath
    ? ["Home"]
    : path.split("/").map(humanizePathSegment);
  const baseNavigationPath = segments.join("/");
  let navigationPath = baseNavigationPath;
  let duplicateNumber = 2;

  while (documentPathByNavigationPath.has(navigationPath)) {
    navigationPath = `${baseNavigationPath} (${duplicateNumber})`;
    duplicateNumber += 1;
  }

  navigationPathByDocumentPath.set(path, navigationPath);
  documentPathByNavigationPath.set(navigationPath, path);
  navigationPathSet.add(navigationPath);
}

const navigationPaths = [...navigationPathSet];

const root = document.documentElement;
const page = document.querySelector(".page");
const output = document.querySelector("#document");
const status = document.querySelector(".status");
const progress = document.querySelector(".progress");
const themeToggle = document.querySelector("#theme-toggle");
const navigationToggle = document.querySelector("#navigation-toggle");
const navigationClose = document.querySelector("#navigation-close");
const navigationScrim = document.querySelector("#navigation-scrim");
const treeContainer = document.querySelector("#document-tree");
const preferredDark = matchMedia("(prefers-color-scheme: dark)").matches;
const preferredReducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let theme = localStorage.getItem("markdown-theme") || (preferredDark ? "dark" : "light");
let highlighter;
let source = "";
let selectedDocumentPath;
let documentRequest = 0;
let renderVersion = 0;
let syncingTreeSelection = false;
let activeViewTransition;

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

function syncTreeSelection(path) {
  const navigationPath = navigationPathByDocumentPath.get(path);
  syncingTreeSelection = true;

  try {
    for (const selectedPath of fileTree.getSelectedPaths()) {
      if (selectedPath !== navigationPath) fileTree.getItem(selectedPath)?.deselect();
    }

    if (navigationPath && !fileTree.getSelectedPaths().includes(navigationPath)) {
      fileTree.getItem(navigationPath)?.select();
    }
  } finally {
    syncingTreeSelection = false;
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
      syncTreeSelection();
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
      syncTreeSelection(path);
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
      syncTreeSelection();
      displayDocumentError(`Could not load this document.\n\n${error.message}`, "Load failed");
      setNavigationOpen(false);
    });
    console.error(error);
  }
}

const fileTree = new FileTree({
  paths: navigationPaths,
  density: "compact",
  flattenEmptyDirectories: false,
  icons: { set: "none" },
  initialExpansion: "open",
  itemHeight: 42,
  unsafeCSS: `
    [data-item-section="icon"] {
      display: none;
    }

    [data-type="item"] {
      align-items: center;
    }

    [data-item-section="spacing"] {
      align-self: stretch;
      height: auto;
    }

    [data-item-section="spacing-item"] {
      border-inline-start: 0;
    }

    [data-item-section="content"] {
      height: auto;
      min-width: 0;
      padding-block: 3px;
      overflow: visible;
      line-height: 1.35;
      white-space: normal;
    }

    :is(
      [data-truncate-group-container],
      [data-truncate-segment-priority],
      [data-truncate-container],
      [data-truncate-grid],
      [data-truncate-grid] > div
    ) {
      display: contents;
    }

    :is(
      [data-truncate-content="overflow"],
      [data-truncate-marker-cell],
      [data-truncate-fill]
    ) {
      display: none !important;
    }

    [data-truncate-content="visible"] {
      display: inline;
      white-space: normal;
    }

    [data-item-type="folder"] > [data-item-section="content"] {
      color: var(--trees-fg-muted);
      font-size: 10px;
      font-weight: 600;
      letter-spacing: .1em;
      text-transform: uppercase;
    }

    [data-item-parent-path="Pages/"][data-item-type="folder"] {
      min-height: 34px;
      padding-block-start: 7px;
      border-block-start: 1px solid var(--trees-border-color);
    }

    [data-item-parent-path="Pages/"][data-item-type="folder"] > [data-item-section="content"] {
      color: var(--trees-fg);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .12em;
    }

    [data-type="item"][data-item-selected="true"] {
      background: transparent;
      font-weight: 600;
    }
  `,
  onSelectionChange(paths) {
    if (syncingTreeSelection) return;

    const navigationPath = [...paths].reverse().find((candidate) => {
      const path = documentPathByNavigationPath.get(candidate);
      return path && path !== selectedDocumentPath;
    });
    const path = documentPathByNavigationPath.get(navigationPath);
    if (path) void navigateToDocument(path, { focusDocument: true });
    else syncTreeSelection(selectedDocumentPath);
  },
});

fileTree.render({ containerWrapper: treeContainer });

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

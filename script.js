import markdown from "./document.md" with { type: "text" };

const [
  { Marked },
  { default: DOMPurify },
  { bundledLanguages, getSingletonHighlighter },
  { fromShikiTheme, renderMermaidSVG },
] = await Promise.all([
  import("https://cdn.jsdelivr.net/npm/marked@16.1.1/+esm"),
  import("https://cdn.jsdelivr.net/npm/dompurify@3.2.6/+esm"),
  import("https://cdn.jsdelivr.net/npm/shiki@3.19.0/+esm"),
  import("https://cdn.jsdelivr.net/npm/beautiful-mermaid@1.1.3/+esm"),
]);

const root = document.documentElement;
const page = document.querySelector(".page");
const output = document.querySelector("#document");
const source = markdown.trim();
const status = document.querySelector(".status");
const progress = document.querySelector(".progress");
const themeToggle = document.querySelector("#theme-toggle");
const preferredDark = matchMedia("(prefers-color-scheme: dark)").matches;
let theme = localStorage.getItem("markdown-theme") || (preferredDark ? "dark" : "light");
let highlighter;

root.dataset.theme = theme;

async function renderDocument() {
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

    const html = await marked.parse(source);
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

    status.textContent = `${Math.max(1, Math.round(source.split(/\s+/).length / 220))} min read`;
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

themeToggle.addEventListener("click", async () => {
  theme = theme === "dark" ? "light" : "dark";
  root.dataset.theme = theme;
  localStorage.setItem("markdown-theme", theme);
  await renderDocument();
});

addEventListener("scroll", () => {
  const scrollable = document.documentElement.scrollHeight - innerHeight;
  const ratio = scrollable > 0 ? scrollY / scrollable : 0;
  progress.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio))})`;
}, { passive: true });

await renderDocument();

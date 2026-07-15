# Markdown Reader

A polished local Markdown viewer with no package manifest or local dependencies.

It renders `document.md` using:

- [Marked](https://marked.js.org/) for GitHub-flavored Markdown
- [Shiki](https://shiki.style/) for syntax highlighting
- [Beautiful Mermaid](https://agents.craft.do/mermaid) for diagrams
- [DOMPurify](https://github.com/cure53/DOMPurify) for sanitization

All libraries are loaded as pinned ES modules from jsDelivr. Bun serves the
viewer locally and imports the Markdown file as text in memory; there is no
separate build step or generated output directory.

## Run it

Start Bun's frontend development server:

```bash
bun --port 5000 ./index.html
```

Open the local URL printed by Bun. The page reloads when the Markdown or viewer
files change.

No `package.json` or Bun configuration file is required.

An internet connection is required to load the CDN modules and web fonts.

## Add your Markdown

Write or paste Markdown in `document.md`. The surrounding `index.html`,
`styles.css`, and `script.js` can remain unchanged.

## Syntax highlighting

Add a language to a fenced code block and Shiki will load its grammar on demand:

````markdown
```typescript
const greeting: string = "Hello"
```
````

Unknown languages fall back to plain text.

## Mermaid diagrams

Use a fenced `mermaid` block:

````markdown
```mermaid
flowchart LR
  A[Markdown] --> B[Beautiful diagram]
```
````

Beautiful Mermaid supports flowcharts, state diagrams, sequence diagrams, class diagrams, ER diagrams, and XY charts.

## Features

- Responsive editorial layout
- Automatic light and dark themes
- Theme preference saved in local storage
- GitHub-flavored Markdown and tables
- Shiki code highlighting with copy controls
- Inline Beautiful Mermaid SVG diagrams
- Sanitized generated markup
- Print-friendly styles
- Reading progress and estimated read time
- Zero cumulative layout shift during startup

## Structure

The canonical implementation and its documentation are:

```text
markdown/
├── docs/
│   └── architecture.md  # Maintainer model and runtime ordering
├── document.md           # Markdown document source
├── index.html            # Page shell
├── script.js             # Imports, rendering, and interactions
├── styles.css            # Visual system, layout, and responsive styles
└── README.md              # Usage reference
```

`document.md` owns the document content. `index.html` owns the page shell.
`styles.css` owns presentation and layout. `script.js` owns imports, rendering,
and interactions.

## Documentation

See [Architecture](docs/architecture.md) for how `document.md`, `index.html`,
`styles.css`, and `script.js` divide responsibilities, how Bun and the browser
construct the document, and which ordering and security invariants maintainers
should preserve.

# Markdown Reader

A polished Markdown viewer with no build step and no local dependencies.

It renders embedded Markdown using:

- [Marked](https://marked.js.org/) for GitHub-flavored Markdown
- [Shiki](https://shiki.style/) for syntax highlighting
- [Beautiful Mermaid](https://agents.craft.do/mermaid) for diagrams
- [DOMPurify](https://github.com/cure53/DOMPurify) for sanitization

All libraries are loaded as pinned ES modules from jsDelivr.

## Run it

Serve the directory with any static web server:

```bash
python3 -m http.server 4173
```

Then open [http://localhost:4173](http://localhost:4173).

An internet connection is required to load the CDN modules and web fonts.

## Add your Markdown

Open `index.html` and replace the contents of the embedded Markdown block:

```html
<script id="markdown" type="text/markdown">
# Your document

Write or paste Markdown here.
</script>
```

The surrounding HTML, `styles.css`, and `script.js` can remain unchanged.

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
├── index.html            # Page shell and embedded Markdown content
├── script.js             # Imports, rendering, and interactions
├── styles.css            # Visual system, layout, and responsive styles
└── README.md              # Usage reference
```

`index.html` owns the page shell and embedded document content. `styles.css`
owns presentation and layout. `script.js` owns imports, rendering, and
interactions.

## Documentation

See [Architecture](docs/architecture.md) for how `index.html`, `styles.css`, and
`script.js` divide responsibilities, how the browser constructs the document,
and which ordering and security invariants maintainers should preserve.

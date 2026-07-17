# Markdown Reader

A polished local Markdown viewer with no package manifest or local dependencies.

It is designed to be copied into a repository of team documentation. Put the
documents the team should read in `pages/`, and a teammate can open the same
reading surface with one Bun command.

It discovers and renders Markdown from `document.md`, `docs/`, and `pages/`
using:

- [Marked](https://marked.js.org/) for GitHub-flavored Markdown
- [Shiki](https://shiki.style/) for syntax highlighting
- [Beautiful Mermaid](https://agents.craft.do/mermaid) for diagrams
- [DOMPurify](https://github.com/cure53/DOMPurify) for sanitization

All libraries are loaded as pinned ES modules from jsDelivr. A small Bun server
serves the viewer at each document path, discovers Markdown on disk, and returns
selected documents as text. There is no separate build step or generated output
directory.

## Run it

No installation step is needed. The reader has no `package.json`, lockfile, or
`node_modules`; browser dependencies load directly from pinned CDN URLs.

Start the local Bun server:

```bash
bun --hot server.js
```

Open `http://localhost:5000`. Set `PORT` to use another port when needed:

```bash
PORT=5174 bun --hot server.js
```

No `package.json` or Bun configuration file is required.

An internet connection is required to load the CDN modules and web fonts.

## Add your Markdown

`document.md` is the default document. Put the documentation being read below
`pages/`; nested directories become expandable navigation branches. The
`docs/` directory is reserved for documentation about the reader itself.
Reload after adding or moving a file so the browser receives the new document
catalog.

Each first-level directory below `pages/` is a documentation vertical. Give it
a `README.md` to add an `Overview` link at the start of that vertical. Vertical
headings collapse or expand their descendants; directory labels below them are
non-clickable section labels.

## Document URLs and links

A document's repository-relative path is also its browser path:

```text
docs/architecture.md                  → /docs/architecture.md
pages/example/README.md               → /pages/example/README.md
pages/example/guides/getting-started.md
                                      → /pages/example/guides/getting-started.md
document.md                            → /
```

The Bun server returns the reader shell for paths below `/docs/` and `/pages/`.
The browser derives the selected document from `location.pathname`, then asks
the document API for that discovered source.

Because browser paths mirror source paths, ordinary relative Markdown links keep
their repository meaning. For example, a link from `pages/example/README.md` to
`guides/getting-started.md` opens
`/pages/example/guides/getting-started.md`.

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
- Path-addressable navigation with native collapsible verticals
- Zero cumulative layout shift during startup

## Structure

The canonical implementation and its documentation are:

```text
markdown/
├── docs/
│   └── architecture.md  # Maintainer model and runtime ordering
├── pages/                # Documents being read
├── document.md           # Markdown document source
├── index.html            # Page shell
├── server.js             # Bun shell routes and Markdown discovery API
├── script.js             # Imports, rendering, and interactions
├── styles.css            # Visual system, layout, and responsive styles
└── README.md              # Usage reference
```

Markdown files own document content. `server.js` owns filesystem discovery and
text delivery. `index.html` owns the page shell. `styles.css` owns presentation
and layout. `script.js` owns navigation, rendering, and interactions.

## Documentation

See [Architecture](docs/architecture.md) for how the server, Markdown sources,
page shell, stylesheet, and browser runtime divide responsibilities, how Bun and
the browser construct a selected document, and which ordering and security
invariants maintainers should preserve.

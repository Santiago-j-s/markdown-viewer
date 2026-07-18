# Markdown Reader

A polished local Markdown viewer with no package manifest or local dependencies.

It is designed to be copied into a repository of team documentation. Put the
documents the team should read in `pages/`, and a teammate can open the same
reading surface with one Bun command.

It renders its bundled `document.md`, discovers Markdown from `pages/`, and can
mount additional local directories using:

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

### Mount local documentation

Create an untracked `markdown.local.json` in the directory where the server is
started to add persistent document roots. Copy `markdown.local.example.json` as
a starting point:

```json
{
  "directories": {
    "project-one": "~/projects/project-one/docs",
    "project-two": "../project-two/docs"
  }
}
```

The keys become URL namespaces and humanized navigation labels. Paths beginning
with `~/` expand from the home directory; other relative paths resolve from the
directory where Bun was started.

Temporarily replace the configured roots for one run:

```bash
bun server.js --dirs ~/volt/api-proxy/docs ~/volt/volt-extension/docs
```

Or add temporary roots on top of `markdown.local.json`:

```bash
bun server.js --add-dirs ~/some-project/docs
```

Both forms retain the built-in `pages/` root. For command-line paths ending in
`docs`, the parent directory supplies the URL key; other paths use their final
directory name.

## Add your Markdown

`document.md` beside `server.js` is always the home document, independently of
the directory where Bun was started. Put working-directory documentation below
`pages/`; nested directories become expandable navigation branches. Additional
mounted roots appear alongside `Pages` in the navigation. Reload after adding or
moving a file so the browser receives the new document list.

Each first-level directory below a document root is a documentation vertical.
Give it a `README.md` to add an `Overview` link at the start of that vertical. A
`README.md` directly inside a root becomes the root overview. Vertical headings
collapse or expand their descendants; root and nested directory labels remain
non-clickable.

## Document URLs and links

A document's repository-relative path is also its browser path:

```text
pages/example/README.md               → /pages/example/README.md
pages/example/guides/getting-started.md
                                       → /pages/example/guides/getting-started.md
volt-extension/architecture.md         → /volt-extension/architecture.md
document.md                            → /
```

The Bun server returns the reader shell for paths below `/pages/` and every
configured root namespace. The browser derives the selected document from
`location.pathname`, then asks the document API for that discovered source.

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
├── src/
│   ├── catalog.js        # Document catalog and Markdown discovery
│   ├── sidebar.js        # Sidebar model, rendering, and interactions
│   └── theme.js          # Theme preference and toggle behavior
├── document.md           # Markdown document source
├── index.html            # Page shell
├── server.js             # Bun shell and document API routes
├── script.js             # Imports, rendering, and interactions
├── styles.css            # Visual system, layout, and responsive styles
└── README.md              # Usage reference
```

Markdown files own document content. `server.js` parses startup input and exposes
Bun routes; `src/catalog.js` resolves the supplied directory declarations into a
document catalog and owns filesystem discovery. `index.html` owns the page shell.
`styles.css` owns presentation and layout. `src/sidebar.js` owns the document
sidebar. `src/theme.js` owns the active theme and persisted preference.
`script.js` owns document navigation, rendering, and reader-level interactions.

## Documentation

See [Architecture](docs/architecture.md) for how the server, Markdown sources,
page shell, stylesheet, and browser runtime divide responsibilities, how Bun and
the browser construct a selected document, and which ordering and security
invariants maintainers should preserve.

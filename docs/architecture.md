# Architecture

## Purpose and scope

`server.js`, the Markdown sources, `index.html`, `styles.css`, and `script.js`
are the canonical implementation of Markdown Reader. Markdown files own document
content, the server owns filesystem discovery and text delivery, the HTML file
owns the page shell, the stylesheet owns presentation and layout, and the
browser script owns navigation, rendering, and interactions. The browser fetches
the pinned CDN dependencies and constructs the finished reading surface. There
is no package manifest, separate build step, or generated output.

This document describes only that canonical implementation.

## File responsibilities

Read the implementation as five distinct responsibilities.

### `styles.css`: visual system and layout

The `<head>` contains document metadata, the inline favicon, remote font
declarations, and a link to `styles.css`. The stylesheet contains:

- theme color variables
- all component, responsive, motion, and print styles

#### Stylesheet organization

`styles.css` is ordered from shared foundations to increasingly specific
surfaces:

1. `:root` defines the light-theme palette and contains the nested
   `&[data-theme="dark"]` override.
2. Global rules establish box sizing, scrolling, selection, the page
   background, and base typography.
3. Page-shell components follow roughly the same order as the HTML: progress
   indicator, top bar, controls, paper, document, and responsive navigation.
4. Element selectors style the HTML produced from Markdown, including
   headings, prose, lists, quotations, inline code, and horizontal rules.
5. Component rules style structures added during rendering: highlighted code
   frames, Mermaid diagrams, table wrappers, images, and error states.
6. Reader and footer rules finish the main layout.
7. Media queries collect narrow-screen, reduced-motion, and print behavior at
   the end of the file.

Native CSS nesting keeps a component's descendants, states, and
pseudo-elements with the rule that owns them. For example, `.icon-button`
contains its ready, hover, icon, and dark-theme rules. Shared Markdown element
selectors remain top-level because they apply to generated article content
rather than one hand-authored component. This organization keeps related rules
local without adding cascade layers or abstractions that a single stylesheet
does not need.

The CSS variables in `:root` and `[data-theme="dark"]` are the visual contract
for the two themes. Component rules consume those variables instead of owning
unrelated colors. The diagram-specific variables bridge the page theme into
Beautiful Mermaid's generated SVG.

The CSS also owns structural alignment and the startup visibility contract.
Parent grid containers place the header controls, centered paper surface, and
footer; their children do not position themselves with compensating margins.
On wide screens, document navigation is a fixed right-edge rail that reserves
no reader width and reveals its tree on hover or keyboard focus. At narrower
widths, the top-bar control opens the same tree as a drawer with a scrim. The
layout reserves stable geometry for the scrollbar and theme button while
keeping unfinished surfaces invisible. The JavaScript does not calculate that
layout; it only changes the readiness attributes and classes that activate the
CSS.

### Markdown sources: document content

`document.md` is the default document. Every `.md` file below `docs/` and
`pages/` is also readable, including files in nested directories. Their relative
paths are both filesystem locations and public document identities.

### `server.js`: discovery and text delivery

The Bun server scans `docs/**/*.md` and `pages/**/*.md` and adds `document.md`
when it exists. `GET /api/documents` returns those relative paths. The browser
uses them to construct the tree and to validate URL selections.

`GET /api/document?path=...` returns one Markdown source. Before reading from
disk, the server requires the requested path to appear in a fresh discovery
result. This allowlist check is the filesystem trust boundary: an arbitrary
query value cannot escape the content roots or read another project file.

### `index.html`: page shell

#### Static page shell

The `<body>` initially contains structural elements but no rendered article:

- `.progress` is the fixed reading-progress line.
- `.topbar` contains the identity, reserved status slot, navigation control, and
  theme button.
- `.workspace` contains the centered reader and responsive document navigation.
- `.reader` groups the paper and footer and owns their alignment and gap.
- `.page` is the paper surface.
- `#document` is the empty article that receives rendered HTML.
- `.footer` describes the local rendering stack.
- `.document-navigation` contains the right-edge browse affordance, drawer
  controls, and file tree.

The shell gives CSS stable elements to size before asynchronous dependencies
finish loading. The header may be displayed immediately, but the page, footer,
status text, and theme control do not become visible until rendering finishes.

### `script.js`: ES-module rendering runtime

The final `<script type="module" src="script.js"></script>` loads the runtime.
`script.js` loads the document catalog while loading Marked, DOMPurify, Shiki,
Beautiful Mermaid, and Pierre Trees concurrently from pinned jsDelivr URLs. The
dynamic imports leave remote module loading to the browser instead of Bun's
frontend bundler. The script owns URL selection, document loading, parsing,
generated markup, runtime interaction, and the transition to the ready state.

Rendering waits for the CDN dependencies and local document API, so both an
internet connection and `server.js` remain runtime requirements. A plain static
file server cannot supply the discovered catalog or validated Markdown source.

## How Bun and the browser construct the document

The rendering sequence is deliberately ordered. Later steps operate on values
or DOM elements created by earlier steps.

### 1. Discover documents, select a path, and choose a theme

The browser receives canonical Markdown paths from `/api/documents`. It derives
humanized paths for Pierre Trees, such as `Home` for `document.md` and
`Docs/Architecture` for `docs/architecture.md`, while retaining maps in both
directions. Tree labels therefore remain readable without changing the path
used by the server or URL. If two canonical paths humanize to the same tree
path, the runtime adds a numeric suffix to keep the display paths unique.

The `doc` query parameter selects one canonical path; without it, the runtime
selects `document.md`. The selected source is fetched from `/api/document` and
stored in `source` for rendering. Browser Back and Forward load the path
represented by the restored URL. Selecting a tree item maps its humanized path
back to the canonical path, loads the document, closes the mobile drawer when
present, and moves keyboard focus to the rendered article.

The initial theme comes from `localStorage` when the reader has selected one
before. Otherwise it comes from `prefers-color-scheme`. Assigning the result to
`data-theme` activates the matching CSS variables before the document is
revealed.

### 2. Create or reuse the Shiki highlighter

`renderDocument()` initializes a singleton Shiki highlighter with the light and
dark GitHub themes. The `||=` assignment matters: changing the theme reruns the
document render but does not rebuild Shiki's highlighter and language registry.

Language grammars are loaded on demand for fenced code blocks. If a requested
language is unknown or fails to load, highlighting falls back to plain text
rather than failing the whole document.

### 3. Interpret Markdown tokens

A new Marked instance is created for each render. Two Marked extension points
divide fenced code blocks by what they require:

- `walkTokens` handles ordinary code blocks asynchronously. It asks Shiki to
  produce highlighted HTML and stores that result on the code token.
- `renderer.code` turns the highlighted token into the visible code frame. For
  a `mermaid` token, it instead stores the Mermaid source in a `Map` and emits
  an empty figure with a unique ID.

Shiki belongs inside token processing because highlighted code is part of the
HTML Marked produces. Mermaid is deferred because Beautiful Mermaid produces
an SVG that is inserted into a specific DOM container after that HTML exists.

### 4. Sanitize and insert the generated HTML

`marked.parse(source)` produces one HTML string. DOMPurify sanitizes that string
before it is assigned to `#document.innerHTML`.

This is the main content trust boundary. Markdown may contain raw HTML, and
Marked may preserve it, but generated content does not enter the live document
until DOMPurify has removed unsafe markup and attributes.

### 5. Enhance the inserted DOM

After insertion, the runtime performs operations that require real elements:

- Each table is placed in a `.table-wrap` scrolling container.
- External links receive a new browsing context and `noopener noreferrer`.
- Mermaid placeholders are looked up by their generated IDs.

These are DOM mutations, not part of Markdown parsing. Moving them into the
token renderer would require constructing equivalent wrapper markup there and
would blur the boundary between source interpretation and page behavior.

### 6. Render and sanitize Mermaid SVGs

The active Shiki theme is converted into diagram colors so code and diagrams
share one visual palette. Beautiful Mermaid renders each stored source string
to SVG.

The runtime removes Beautiful Mermaid's duplicate font import because the page
already loaded that font. It then sanitizes the SVG with DOMPurify's SVG
profile before inserting it into the placeholder.

SVG sanitization is a second trust boundary. Sanitizing the earlier HTML does
not cover SVG strings that are created afterward.

A failure in one diagram is contained to that figure and displayed there. It
does not abort the rest of the document render.

### 7. Register interactions

Once code frames exist, each copy button receives a click handler. The handler
reads the displayed code and writes it to the browser clipboard. This is a
browser side effect; it does not send data over the network.

The page-level interactions are registered separately:

- The theme button mutates the in-memory `theme`, persists the choice in
  `localStorage`, changes `data-theme`, and reruns `renderDocument()`.
- The navigation toggle, close control, scrim, and Escape key mutate
  `data-navigation` for the narrow-screen drawer. Wide-screen disclosure is a
  CSS hover and focus-within behavior and does not add navigation state.
- The scroll handler reads the current scroll position and updates the progress
  element's CSS transform. It does not rerender Markdown.

### 8. Commit the ready state

Only after HTML, diagrams, table wrappers, links, and copy handlers are complete
does the runtime expose the document:

1. Write the estimated read time into the reserved status slot.
2. Set `data-ready` on the root element to reveal the theme button.
3. Add `.ready` to `.page` to reveal the paper surface and footer.

This order is the visual commit point. Before it, incomplete content may change
the hidden page's height without moving a visible surface. After it, the user
receives the completed document rather than a sequence of loading states.

The error path uses the same readiness transition so a dependency or rendering
failure cannot leave the page permanently blank.

## State and ownership

The core runtime state includes five values:

| State | Owner | Lifetime | Consequence |
| --- | --- | --- | --- |
| `theme` | `script.js` | Current page | Selects Shiki and page colors |
| Theme preference | `localStorage` | Future visits | Overrides the OS preference |
| `highlighter` | `script.js` | Current page | Reuses loaded themes and grammars |
| Selected document path | URL and `script.js` | Current history entry | Selects the tree item and source request |
| `source` | `script.js` | Until another document loads | Supplies Markdown to the renderer |

The rendered article is derived from the selected source and may be replaced
when either the path or theme changes. The local server receives document-list
and document-read requests; the reader exposes no content mutation endpoint.

## Readiness and layout stability

Readiness is not a general loading indicator. It is a contract between the
runtime and CSS about when visible geometry is final.

- `scrollbar-gutter: stable` reserves scrollbar width before document height is
  known, preventing the centered header from moving horizontally.
- The status slot and theme button reserve fixed widths before their contents
  become visible.
- `.page` remains in normal layout but is invisible while its content is being
  constructed.
- The footer and theme button share the same readiness boundary.

Removing only the opacity rules is not equivalent to removing readiness. The
associated reserved dimensions are what prevent cumulative layout shift.

## Safe customization boundaries

### Replace document content

Edit `document.md` to change the default document. Add nested Markdown below
`docs/` or `pages/` to add navigable documents. Reload after adding or moving a
file so the browser receives a fresh catalog.

### Change the color system

Edit the light and dark custom properties near the start of the stylesheet.
Keep the diagram variables aligned with the surrounding page variables so SVGs
continue to belong to the same theme.

### Change typography or page composition

Edit the component CSS and static shell together when their geometry is
coupled. Let the nearest parent grid own component placement and spacing; keep
child margins for prose rhythm or deliberate optical alignment rather than
structural positioning. In particular, preserve reserved dimensions for
initially hidden header controls.

### Change parsing or rendering behavior

Work inside `renderDocument()` in `script.js` and preserve the sequence:

```text
highlight tokens
  → parse Markdown
  → sanitize HTML
  → insert HTML
  → enhance DOM
  → render and sanitize SVG
  → register interactions
  → reveal completed surfaces
```

### Change dependencies

Update pinned CDN versions deliberately and test the browser-facing API. There
is no package manager lockfile to protect this runtime from an incompatible URL
change.

## Invariants to preserve

- Do not insert Marked output before sanitizing it.
- Do not insert Beautiful Mermaid output before sanitizing it as SVG.
- Do not render diagrams before their placeholder elements exist.
- Do not reveal the page before all visible enhancements are complete.
- Do not remove reserved header geometry without rechecking layout shift.
- Do not recreate the Shiki highlighter for every theme change.
- Do not use humanized tree labels as server paths; map them back to discovered
  canonical paths before loading or updating the URL.
- Do not turn an arbitrary document query into a filesystem read; retain the
  server-side discovered-path check.

These rules are the pressure behind the current ordering. Bypassing them can
produce unsafe markup, missing diagrams, redundant network and initialization
work, or visible startup movement even when the final page looks correct.

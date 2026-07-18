# Architecture

## Purpose and scope

`server.js`, the Markdown sources, `index.html`, `styles.css`, `script.js`, and
the modules below `src/` are the canonical implementation of Markdown Reader.
Markdown files own document content, the server owns filesystem discovery and
text delivery, the HTML file owns the page shell, the stylesheet owns
presentation and layout, the sidebar module owns document browsing, and the
browser entry point owns document navigation and rendering. The browser fetches
the pinned CDN dependencies and constructs the finished reading surface. There
is no package manifest, separate build step, or generated output.

This document describes only that canonical implementation.

## Why the reader has this shape

The goal is to make a repository of Markdown documents easy to share with a
team without first turning that repository into an application project. The
reader should be portable as a small set of files: copy it into another
directory, place the documents to be read in `pages/`, and it works without
adapting the reader to that repository.

A teammate should only need the repository, Bun, and one command:

```bash
bun --hot server.js
```

They should not need to install project dependencies, understand a frontend
toolchain, generate a document index, or rebuild an artifact after editing or
adding Markdown. The documents remain ordinary files that can be reviewed in
Git, read without the viewer, and reorganized without changing application
code.

The implementation choices follow from that portability goal:

- **Bun provides the single entry point.** One small server file can serve the
  reader, discover Markdown below the working directory, mount additional local
  directories, and return selected documents. The bundled home document remains
  relative to `server.js`; working content and local configuration remain
  relative to `Bun.cwd`.
- **Browser libraries come from pinned CDN URLs.** The copied directory does
  not need a package manifest, lockfile, dependency installation, `node_modules`,
  or a generated bundle. Exact top-level versions avoid silently adopting a new
  library release each time the reader starts.
- **Document discovery happens at runtime.** Adding or moving a Markdown file
  does not require maintaining a second catalog or running a generation step.
  The directory tree is the document catalog.
- **Markdown is delivered through a narrow local API.** The browser receives
  only files discovered under the supported content roots. This makes portable
  discovery possible without turning an arbitrary URL path into unrestricted
  filesystem access.

This shape intentionally trades offline self-containment for copyability and
low setup. Team members need Bun and an internet connection for the CDN modules
and web fonts. If offline use, strict content-security policy, supply-chain
auditing, or reproducible deployment becomes more important than keeping each
docs repository dependency-free, the project should vendor or package the
browser dependencies and accept the corresponding install or build workflow.

### Content roots and repository policy

The reader has two built-in source roles:

- `document.md` beside `server.js` is the stable home document.
- `pages/` below `Bun.cwd` contains the documentation being presented.

An untracked `markdown.local.json` below `Bun.cwd` can add machine-local roots.
Each configured key is both a public URL namespace and the source of its
humanized navigation label. `--dirs` replaces those configured roots for one
run, while `--add-dirs` appends temporary roots. Neither option removes the
built-in `pages/` root.

This public repository tracks an empty `pages/` placeholder but ignores its
contents because real rendered content may be private and should not be
committed here accidentally. That ignore rule is a policy of this repository,
not a statement that `pages/` is temporary or secondary. A private repository
created from the reader should remove `pages/.gitignore` and commit the content.

The runtime deliberately discovers `pages/` regardless of whether Git tracks
it. Content-root behavior belongs to the reader; visibility and sharing policy
belong to the repository containing it. This repository's `docs/` directory
maintains the reader itself but is not a rendered root by default.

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
no reader width and reveals its index on hover or keyboard focus. At narrower
widths, the top-bar control opens the same index as a drawer with a scrim. The
layout reserves stable geometry for the scrollbar and theme button while
keeping unfinished surfaces invisible. The JavaScript does not calculate that
layout; it only changes the readiness attributes and classes that activate the
CSS.

### Markdown sources: document content

`document.md` beside `server.js` is the default document. Every `.md` file below
the working directory's `pages/` root and any configured roots is also readable,
including files in nested directories. A mounted root's key and source-relative
path form its public document identity without exposing its filesystem location.

### `src/catalog.js` and `server.js`: discovery and text delivery

At startup, `server.js` parses command-line options with `util.parseArgs`, reads
local configuration when applicable, and applies precedence in one top-to-bottom
flow. It passes the stable home source, base directory, and selected directory
declarations to `src/catalog.js`; the catalog has no knowledge of CLI options or
local configuration.

The catalog resolves those declarations into document roots, derives their
labels and stable shell route patterns once, and exposes `listDocuments` and
`findDocument` operations over them. Request-time filesystem discovery remains
fresh without reconstructing startup configuration or reinterpreting root keys.
`server.js` associates the catalog's shell routes with `index.html` and keeps the
API response construction visible.

`GET /api/documents` returns the home identity plus each root's key, label, and
current document paths. The browser uses that structure to construct the
navigation index and validate pathname selections.

The reader shell is served at `/`, `/pages/*`, and each configured root's
namespace. Root selects `document.md`; mounted paths combine the root key with
the path relative to its source directory.
The wildcard shell routes do not read Markdown directly. They let a direct
document URL boot the browser runtime, which then checks the pathname against
the discovered catalog and requests the source through the API.

`GET /api/document?path=...` returns one Markdown source. Before reading from
disk, the server requires the requested path to appear in a fresh discovery
result. This allowlist check is the filesystem trust boundary: neither an
arbitrary shell pathname nor an arbitrary API query can escape the content
roots or read another project file.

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
  controls, and native document index.

The shell gives CSS stable elements to size before asynchronous dependencies
finish loading. The header may be displayed immediately, but the page, footer,
status text, and theme control do not become visible until rendering finishes.

### `src/sidebar.js`: document browsing

`src/sidebar.js` derives the navigation tree from the browser document catalog,
renders it into the existing shell, and owns sidebar selection, vertical
expansion, drawer state, and its toggle, close, scrim, Escape, and link
interactions. Its caller supplies the canonical document URL function and the
action to perform when a document is selected.

The tree is a discriminated union of document, overview, group, and vertical
nodes. Roots are top-level groups, and each `README.md` becomes an overview
child. Inert templates in `index.html` define the corresponding DOM shapes;
`src/sidebar.js` selects a shape, binds its node, and recursively renders its
children.

The module exposes only `setSelectedPath(path)` and `close()` to the reader. Its
internal DOM elements, path-to-link map, tree rendering, and interaction state
remain private to the sidebar.

### `src/theme.js`: theme preference

`src/theme.js` chooses the initial theme from the persisted preference or the
operating-system color scheme, applies it to the page, and owns the theme-toggle
interaction. It exposes the current theme to the renderer and notifies its
caller through a registered change callback; the caller remains responsible for
rerendering content.

### `script.js`: ES-module rendering runtime

The final `<script type="module" src="/script.js"></script>` loads the runtime.
The root-absolute script and stylesheet URLs remain valid when the shell is
loaded at a nested document path.

`script.js` loads the document catalog while loading Marked, DOMPurify, Shiki,
and Beautiful Mermaid concurrently from pinned jsDelivr URLs. The dynamic
imports leave remote module loading to the browser instead of Bun's frontend
bundler. The script creates the sidebar and owns URL selection, document loading,
parsing, generated markup, reader-level interaction, and the transition to the
ready state.

Rendering waits for the CDN dependencies and local document API, so both an
internet connection and `server.js` remain runtime requirements. A plain static
file server cannot supply the discovered catalog or validated Markdown source.

## How Bun and the browser construct the document

The rendering sequence is deliberately ordered. Later steps operate on values
or DOM elements created by earlier steps.

### 1. Discover documents, select a path, and choose a theme

The browser receives the structured roots and canonical Markdown paths from
`/api/documents`. The sidebar inserts their relative segments into a nested
`Map`. Root labels come from the server catalog; document nodes retain their
canonical paths while displaying humanized labels. Labels therefore remain
readable without becoming filesystem paths or document identities.

A first-level `<root>/<vertical>/README.md` is an index for that vertical. The
runtime renders it as the first `Overview` link beneath a collapsible vertical
heading rather than exposing `README` as a label. A `README.md` directly below a
root becomes that root's overview. Root labels remain permanently visible; the
heading for each vertical is a native button that changes only descendant
visibility. Category directories are native text labels, and documents are
native links. The current document's vertical expands automatically while other
verticals remain collapsed.

The index uses ordinary lists, links, buttons, and `aria-current`. Indentation
carries hierarchy without guide lines. Vertical headings use stronger type,
non-clickable directory labels use lower-emphasis type, and the selected
document uses foreground color and weight rather than a background or left-edge
marker. Rows use explicit typography so browser text inflation cannot silently
change their intended dimensions.

`location.pathname` selects the canonical path; `/` selects `document.md`.
`documentURL()` encodes source-path segments for links, and
`documentPathFromLocation()` recovers the source path from the browser URL. The
selected source is fetched from `/api/document` and stored in `source` for
rendering. Browser Back and Forward load the canonical path represented by the
restored URL. Selecting an index link pushes that path, loads the document,
closes the mobile drawer when present, and moves keyboard focus to the rendered
article.

Path identity also preserves Markdown's relative-link semantics. A link such as
`provisional/understanding-backlog.md` in `pages/hubspot/README.md` resolves to
`/pages/hubspot/provisional/understanding-backlog.md`. Bun serves the shell at
that path, and the runtime selects the corresponding discovered source.

After the initial document is visible, navigation fetches the next Markdown
before starting a view transition. The current article and reading time remain
visible during that request instead of briefly changing to a loading state.
Once the source is available, `updateDocumentView()` replaces the article and
reading time inside the browser's View Transitions API update callback. This
keeps network latency outside the animation and gives the browser both the old
and new rendered states to animate.

The article and top-bar reading time have separate transition names. The root
snapshot does not animate, so the header, paper, and navigation remain stable
while the article performs a short fade-through and the reading time changes
independently. Browsers without `document.startViewTransition`, initial page
loads, and users who request reduced motion take the same update path without
animation.

`src/theme.js` takes the initial theme from `localStorage` when the reader has
selected one before. Otherwise it uses `prefers-color-scheme`. Assigning the
result to `data-theme` activates the matching CSS variables before the document
is revealed.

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

- `src/theme.js` handles the theme button, persists the choice in `localStorage`,
  and changes `data-theme`. Its reader callback reruns `renderDocument()`.
- The navigation toggle, close control, scrim, and Escape key mutate
  `data-navigation` for the narrow-screen drawer. Wide-screen disclosure is a
  CSS hover and focus-within behavior and does not add navigation state.
- Document selection and browser history navigation fetch the next source,
  then call `updateDocumentView()` to commit the rendered article and reading
  time with progressive view-transition enhancement.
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
| `theme` | `src/theme.js` | Current page | Selects Shiki and page colors |
| Theme preference | `localStorage` | Future visits | Overrides the OS preference |
| `highlighter` | `script.js` | Current page | Reuses loaded themes and grammars |
| Selected document path | URL pathname and `script.js` | Current history entry | Selects the index link and source request |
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

Edit the `document.md` beside `server.js` to change the stable home document. Add
working-directory content below `pages/`, or add machine-local roots through
`markdown.local.json`. Reload after adding or moving a file so the browser
receives a fresh document list.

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

- The reader remains portable as a small set of files that can be copied into a
  different documentation repository without code changes.
- A teammate with Bun can clone that repository and start the reader with one
  command, without installing project dependencies or running a build.
- Markdown remains ordinary repository content; adding or moving a page does
  not require maintaining a generated catalog.
- The home document remains relative to `server.js`; `pages/`, local
  configuration, and configured relative paths remain relative to `Bun.cwd`.
- Machine-specific roots stay in the ignored `markdown.local.json` or in
  command-line arguments rather than entering tracked reader configuration.
- `pages/` remains the built-in root for documents being presented. Its
  ignored status in this public repository must not be interpreted as runtime
  behavior or as a reason to remove its support.
- `docs/` remains the tracked home of self-referential reader documentation but
  is not discovered as a rendered root by default.
- Do not insert Marked output before sanitizing it.
- Do not insert Beautiful Mermaid output before sanitizing it as SVG.
- Do not render diagrams before their placeholder elements exist.
- Do not reveal the page before all visible enhancements are complete.
- Do not remove reserved header geometry without rechecking layout shift.
- Do not recreate the Shiki highlighter for every theme change.
- Do not start a document view transition before its Markdown request
  completes; network latency should not hold an old-page snapshot open.
- Do not animate the root view-transition snapshot; the surrounding reader
  shell remains stable while article content and reading time change.
- Do not use humanized index labels as server paths; retain canonical discovered
  paths on link elements and in browser history.
- Keep browser document paths aligned with each root's source-relative paths so
  direct loads and relative Markdown links preserve the same identity.
- Do not turn an arbitrary shell pathname or document API query into a
  filesystem read; retain the server-side discovered-path check.

These rules are the pressure behind the current ordering. Bypassing them can
produce unsafe markup, missing diagrams, redundant network and initialization
work, or visible startup movement even when the final page looks correct.

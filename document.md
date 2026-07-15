# A quieter place for ideas

This page turns **Markdown** into a focused, carefully typeset document. It supports GitHub-flavored Markdown, richly highlighted code, responsive tables, and diagrams rendered with [Beautiful Mermaid](https://agents.craft.do/mermaid).

> Good tools recede into the background and leave the thought itself in focus.

## One file, clear boundaries

To use this viewer, edit `document.md`. Everything else can stay exactly as it is.

```typescript
type DocumentState = {
  markdown: string
  theme: 'light' | 'dark'
}

const render = async ({ markdown, theme }: DocumentState) => {
  const html = await parseMarkdown(markdown, theme)
  return sanitize(html)
}
```

### Diagrams belong beside the prose

Use a fenced code block with the `mermaid` language. Beautiful Mermaid turns it into an inline SVG that remains crisp at every size.

```mermaid
flowchart LR
  A[Write Markdown] --> B{Content type}
  B -->|Prose| C[Beautiful typography]
  B -->|Code| D[Shiki highlighting]
  B -->|Diagram| E[Beautiful Mermaid]
  C --> F[One calm document]
  D --> F
  E --> F
```

## Small details, deliberately handled

- [x] Automatic light and dark themes
- [x] Copy controls for code blocks
- [x] Sanitized Markdown output
- [x] Print-friendly styling
- [x] Reading progress at the top edge

| Layer | Library | Role |
| :-- | :-- | :-- |
| Markdown | Marked | GitHub-flavored parsing |
| Code | Shiki | TextMate-quality highlighting |
| Diagrams | Beautiful Mermaid | Fast, polished SVG output |
| Safety | DOMPurify | Sanitized generated markup |

---

Run `bun --port 5000 ./index.html` and begin writing.

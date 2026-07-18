const minorTitleWords = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

/**
 * @typedef {object} DocumentCatalogRoot
 * @property {string} key
 * @property {string} label
 * @property {string[]} documents
 */

/**
 * @typedef {object} DocumentCatalog
 * @property {string} home
 * @property {DocumentCatalogRoot[]} roots
 */

/**
 * @typedef {object} DocumentNode
 * @property {"document"} type
 * @property {string} label
 * @property {string} path
 */

/**
 * @typedef {object} OverviewNode
 * @property {"overview"} type
 * @property {string} path
 */

/**
 * @typedef {object} GroupNode
 * @property {"group"} type
 * @property {string} label
 * @property {Map<string, DocumentIndexNode>} children
 */

/**
 * @typedef {object} VerticalNode
 * @property {"vertical"} type
 * @property {string} label
 * @property {Map<string, DocumentIndexNode>} children
 */

/** @typedef {DocumentNode | OverviewNode | GroupNode | VerticalNode} DocumentIndexNode */

/**
 * @param {string} segment
 */
function humanizePathSegment(segment) {
  const words = segment.replace(/\.md$/i, "").split(/[-_]+/);
  return words.map((word, wordIndex) => {
    const isEdgeWord = wordIndex === 0 || wordIndex === words.length - 1;
    if (!isEdgeWord && minorTitleWords.has(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(" ");
}

/**
 * @param {DocumentCatalog} catalog
 */
function createDocumentIndex(catalog) {
  /** @type {Map<string, DocumentIndexNode>} */
  const index = new Map();

  index.set(catalog.home, {
    type: "document",
    label: "Home",
    path: catalog.home,
  });

  for (const root of catalog.roots) {
    /** @type {GroupNode} */
    const rootNode = {
      type: "group",
      label: root.label,
      children: new Map(),
    };
    index.set(root.key, rootNode);

    for (const path of root.documents) {
      const relativePath = path.slice(root.key.length + 1);
      if (/^README\.md$/i.test(relativePath)) {
        rootNode.children = new Map([
          [path, { type: "overview", path }],
          ...rootNode.children,
        ]);
        continue;
      }

      const verticalIndex = relativePath.match(/^([^/]+)\/README\.md$/i);
      if (verticalIndex) {
        const segment = verticalIndex[1];
        let vertical = rootNode.children.get(segment);
        if (!vertical) {
          vertical = {
            type: "vertical",
            label: humanizePathSegment(segment),
            children: new Map(),
          };
          rootNode.children.set(segment, vertical);
        }
        if (vertical.type !== "vertical") {
          throw new Error(`Expected ${segment} to be a document vertical`);
        }

        vertical.children = new Map([
          [path, { type: "overview", path }],
          ...vertical.children,
        ]);
        continue;
      }

      const segments = relativePath.split("/");

      let children = rootNode.children;
      for (const [segmentIndex, segment] of segments.entries()) {
        const isDocument = segmentIndex === segments.length - 1;
        if (isDocument) {
          if (!children.has(segment)) {
            children.set(segment, {
              type: "document",
              label: humanizePathSegment(segment),
              path,
            });
          }
          continue;
        }

        let group = children.get(segment);
        if (!group) {
          group = {
            type: segmentIndex === 0 ? "vertical" : "group",
            label: humanizePathSegment(segment),
            children: new Map(),
          };
          children.set(segment, group);
        }
        if (group.type !== "group" && group.type !== "vertical") {
          throw new Error(`Expected ${segment} to be a document group`);
        }

        children = group.children;
      }
    }
  }

  return index;
}

/**
 * @param {boolean} open
 */
function setOpen(open) {
  const pageRoot = document.documentElement;
  const toggle = document.querySelector("#navigation-toggle");

  if (open) pageRoot.dataset.navigation = "open";
  else delete pageRoot.dataset.navigation;

  toggle.ariaExpanded = String(open);
  toggle.ariaLabel = open
    ? "Close document navigation"
    : "Open document navigation";
}

/**
 * @param {Element} vertical
 * @param {boolean} expanded
 */
function setVerticalExpanded(vertical, expanded) {
  const toggle = vertical.querySelector(":scope > .document-vertical-heading");
  const list = vertical.querySelector(":scope > .document-list");
  toggle.ariaExpanded = String(expanded);
  list.hidden = !expanded;
}

/**
 * @param {object} options
 * @param {DocumentIndexNode} options.node
 * @param {(path: string) => string} options.documentURL
 * @param {string} options.nodeId
 */
function renderNode({ node, documentURL, nodeId }) {
  const templates = document.querySelector("#document-index-templates").content;

  switch (node.type) {
    case "document": {
      const item = templates
        .querySelector('[data-document-template="document"]')
        .cloneNode(true);

      const link = item.querySelector(".document-link");
      link.textContent = node.label;
      link.href = documentURL(node.path);
      link.dataset.documentPath = node.path;
      return item;
    }

    case "overview": {
      const item = templates
        .querySelector('[data-document-template="overview"]')
        .cloneNode(true);

      const link = item.querySelector(".document-link");
      link.href = documentURL(node.path);
      link.dataset.documentPath = node.path;
      return item;
    }

    case "group": {
      const item = templates
        .querySelector('[data-document-template="group"]')
        .cloneNode(true);
      const renderedChildren = [...node.children.values()].map((child, index) =>
        renderNode({
          node: child,
          documentURL,
          nodeId: `${nodeId}-${index}`,
        })
      );

      item.querySelector(".document-group").textContent = node.label;
      item.querySelector(".document-list").append(...renderedChildren);
      return item;
    }

    case "vertical": {
      const item = templates
        .querySelector('[data-document-template="vertical"]')
        .cloneNode(true);
      const renderedChildren = [...node.children.values()].map((child, index) =>
        renderNode({
          node: child,
          documentURL,
          nodeId: `${nodeId}-${index}`,
        })
      );

      const heading = item.querySelector(".document-vertical-heading");
      const childList = item.querySelector(".document-list");
      const listId = `document-vertical-${nodeId}`;

      heading.dataset.verticalLabel = node.label;
      heading.setAttribute("aria-controls", listId);
      heading.querySelector(".document-vertical-title").textContent = node.label;
      childList.id = listId;
      childList.append(...renderedChildren);

      setVerticalExpanded(item, false);
      return item;
    }
  }
}

/**
 * @param {object} options
 * @param {Map<string, DocumentIndexNode>} options.documentIndex
 * @param {(path: string) => string} options.documentURL
 */
function renderDocumentIndex({ documentIndex, documentURL }) {
  const indexContainer = document.querySelector("#document-index");
  const renderedNodes = [...documentIndex.values()].map((node, index) =>
    renderNode({
      node,
      documentURL,
      nodeId: String(index),
    })
  );

  const documentList = document.createElement("ul");
  documentList.className = "document-list";
  documentList.append(...renderedNodes);
  indexContainer.append(documentList);

  return new Map(
    [...indexContainer.querySelectorAll("a[data-document-path]")]
      .map((link) => [link.dataset.documentPath, link]),
  );
}

/**
 * @param {object} options
 * @param {Map<string, HTMLAnchorElement>} options.linksByPath
 * @param {string | undefined} options.path
 */
function setSelectedPath({ linksByPath, path }) {
  const indexContainer = document.querySelector("#document-index");
  indexContainer
    .querySelector('[aria-current="page"]')
    ?.removeAttribute("aria-current");
  const currentLink = linksByPath.get(path);
  currentLink?.setAttribute("aria-current", "page");

  const currentVertical = currentLink?.closest(".document-vertical");
  for (const vertical of indexContainer.querySelectorAll(".document-vertical")) {
    setVerticalExpanded(vertical, vertical === currentVertical);
  }
}

/**
 * @param {object} options
 * @param {MouseEvent} options.event
 * @param {(selection: { path: string }) => void} options.onSelectDocument
 */
function handleIndexClick({ event, onSelectDocument }) {
  const target = /** @type {Element} */ (event.target);
  const toggle = target.closest(".document-vertical-heading");
  if (toggle) {
    const vertical = toggle.closest(".document-vertical");
    setVerticalExpanded(vertical, toggle.ariaExpanded !== "true");
    return;
  }

  const link = target.closest("a[data-document-path]");
  if (
    !link ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) return;

  event.preventDefault();
  onSelectDocument({ path: link.dataset.documentPath });
}

/**
 * @param {object} options
 * @param {KeyboardEvent} options.event
 */
function handleKeydown({ event }) {
  if (event.key !== "Escape" || document.documentElement.dataset.navigation !== "open") return;

  setOpen(false);
  document.querySelector("#navigation-toggle").focus();
}

/**
 * @param {object} options
 * @param {DocumentCatalog} options.catalog
 * @param {(path: string) => string} options.documentURL
 * @param {(selection: { path: string }) => void} options.onSelectDocument
 */
export function createSidebar({ catalog, documentURL, onSelectDocument }) {
  const linksByPath = renderDocumentIndex({
    documentIndex: createDocumentIndex(catalog),
    documentURL,
  });

  document.querySelector("#document-index").addEventListener("click", (event) => {
    handleIndexClick({ event, onSelectDocument });
  });
  document.querySelector("#navigation-toggle").addEventListener("click", () => {
    setOpen(document.documentElement.dataset.navigation !== "open");
  });
  document.querySelector("#navigation-close").addEventListener("click", () => setOpen(false));
  document.querySelector("#navigation-scrim").addEventListener("click", () => setOpen(false));
  addEventListener("keydown", (event) => {
    handleKeydown({ event });
  });

  return {
    /** @param {string | undefined} path */
    setSelectedPath: (path) => setSelectedPath({ linksByPath, path }),
    close: () => setOpen(false),
  };
}

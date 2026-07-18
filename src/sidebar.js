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
 * @typedef {object} Sidebar
 * @property {HTMLElement} pageRoot
 * @property {HTMLElement} indexContainer
 * @property {HTMLButtonElement} toggle
 * @property {HTMLButtonElement} closeButton
 * @property {HTMLButtonElement} scrim
 * @property {HTMLTemplateElement} templates
 * @property {Map<string, DocumentIndexNode>} documentIndex
 * @property {Map<string, HTMLAnchorElement>} linksByPath
 * @property {(path: string) => string} documentURL
 * @property {(path: string) => void} onSelectDocument
 * @property {number} verticalId
 */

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
 * @param {Sidebar} sidebar
 * @param {boolean} open
 */
function setOpen(sidebar, open) {
  if (open) sidebar.pageRoot.dataset.navigation = "open";
  else delete sidebar.pageRoot.dataset.navigation;

  sidebar.toggle.ariaExpanded = String(open);
  sidebar.toggle.ariaLabel = open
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
 * @param {Sidebar} sidebar
 * @param {Map<string, DocumentIndexNode>} nodes
 * @param {HTMLUListElement} list
 */
function renderDocumentNodes(sidebar, nodes, list) {
  for (const node of nodes.values()) {
    let item;

    switch (node.type) {
      case "document": {
        item = sidebar.templates.content
          .querySelector('[data-document-template="document"]')
          .cloneNode(true);

        const link = item.querySelector(".document-link");
        link.textContent = node.label;
        link.href = sidebar.documentURL(node.path);
        link.dataset.documentPath = node.path;
        sidebar.linksByPath.set(node.path, link);
        break;
      }

      case "overview": {
        item = sidebar.templates.content
          .querySelector('[data-document-template="overview"]')
          .cloneNode(true);

        const link = item.querySelector(".document-link");
        link.href = sidebar.documentURL(node.path);
        link.dataset.documentPath = node.path;
        sidebar.linksByPath.set(node.path, link);
        break;
      }

      case "group": {
        item = sidebar.templates.content
          .querySelector('[data-document-template="group"]')
          .cloneNode(true);
        item.querySelector(".document-group").textContent = node.label;
        renderDocumentNodes(
          sidebar,
          node.children,
          item.querySelector(".document-list"),
        );
        break;
      }

      case "vertical": {
        item = sidebar.templates.content
          .querySelector('[data-document-template="vertical"]')
          .cloneNode(true);

        const heading = item.querySelector(".document-vertical-heading");
        const childList = item.querySelector(".document-list");
        const listId = `document-vertical-${++sidebar.verticalId}`;

        heading.dataset.verticalLabel = node.label;
        heading.setAttribute("aria-controls", listId);
        heading.querySelector(".document-vertical-title").textContent = node.label;
        childList.id = listId;

        renderDocumentNodes(sidebar, node.children, childList);
        setVerticalExpanded(item, false);
        break;
      }
    }

    list.append(item);
  }
}

/**
 * @param {Sidebar} sidebar
 * @param {string | undefined} path
 */
function setSelectedPath(sidebar, path) {
  sidebar.indexContainer
    .querySelector('[aria-current="page"]')
    ?.removeAttribute("aria-current");
  const currentLink = sidebar.linksByPath.get(path);
  currentLink?.setAttribute("aria-current", "page");

  const currentVertical = currentLink?.closest(".document-vertical");
  for (const vertical of sidebar.indexContainer.querySelectorAll(".document-vertical")) {
    setVerticalExpanded(vertical, vertical === currentVertical);
  }
}

/**
 * @param {Sidebar} sidebar
 * @param {MouseEvent} event
 */
function handleIndexClick(sidebar, event) {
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
  sidebar.onSelectDocument(link.dataset.documentPath);
}

/**
 * @param {Sidebar} sidebar
 * @param {KeyboardEvent} event
 */
function handleKeydown(sidebar, event) {
  if (event.key !== "Escape" || sidebar.pageRoot.dataset.navigation !== "open") return;

  setOpen(sidebar, false);
  sidebar.toggle.focus();
}

/**
 * @param {object} options
 * @param {DocumentCatalog} options.catalog
 * @param {(path: string) => string} options.documentURL
 * @param {(path: string) => void} options.onSelectDocument
 */
export function createSidebar({ catalog, documentURL, onSelectDocument }) {
  /** @type {Sidebar} */
  const sidebar = {
    pageRoot: document.documentElement,
    indexContainer: document.querySelector("#document-index"),
    toggle: document.querySelector("#navigation-toggle"),
    closeButton: document.querySelector("#navigation-close"),
    scrim: document.querySelector("#navigation-scrim"),
    templates: document.querySelector("#document-index-templates"),
    documentIndex: createDocumentIndex(catalog),
    linksByPath: new Map(),
    documentURL,
    onSelectDocument,
    verticalId: 0,
  };

  const documentList = document.createElement("ul");
  documentList.className = "document-list";
  renderDocumentNodes(sidebar, sidebar.documentIndex, documentList);
  sidebar.indexContainer.append(documentList);
  sidebar.indexContainer.addEventListener("click", (event) => {
    handleIndexClick(sidebar, event);
  });
  sidebar.toggle.addEventListener("click", () => {
    setOpen(sidebar, sidebar.pageRoot.dataset.navigation !== "open");
  });
  sidebar.closeButton.addEventListener("click", () => setOpen(sidebar, false));
  sidebar.scrim.addEventListener("click", () => setOpen(sidebar, false));
  addEventListener("keydown", (event) => {
    handleKeydown(sidebar, event);
  });

  return {
    /** @param {string | undefined} path */
    setSelectedPath: (path) => setSelectedPath(sidebar, path),
    close: () => setOpen(sidebar, false),
  };
}

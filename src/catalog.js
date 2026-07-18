import { homedir } from "node:os";
import { join, resolve } from "node:path";

const markdownGlob = new Bun.Glob("**/*.md");

/**
 * @typedef {object} DocumentHome
 * @property {string} path
 * @property {string} source
 */

/**
 * @typedef {object} DirectoryDeclaration
 * @property {string} key
 * @property {string} path
 */

/**
 * @typedef {object} DocumentRoot
 * @property {string} key
 * @property {string} label
 * @property {string} directory
 */

/**
 * @typedef {object} DocumentCatalog
 * @property {DocumentHome} home
 * @property {DocumentRoot[]} roots
 * @property {string[]} shellRoutes
 */

/**
 * @param {string} baseDirectory
 * @param {string} path
 */
function resolveWithExpansion(baseDirectory, path) {
  const expandedPath = path === "~"
    ? homedir()
    : path.startsWith("~/")
      ? join(homedir(), path.slice(2))
      : path;

  return resolve(baseDirectory, expandedPath);
}

/**
 * @param {string} key
 */
function humanizeKey(key) {
  return key
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * @param {DocumentCatalog} catalog
 */
async function listDocuments(catalog) {
  const listedRoots = [];

  for (const root of catalog.roots) {
    const documents = [];

    for await (const relativePath of markdownGlob.scan({
      cwd: root.directory,
      onlyFiles: true,
    })) {
      documents.push(`${root.key}/${relativePath}`);
    }

    listedRoots.push({
      key: root.key,
      label: root.label,
      documents: documents.sort((left, right) => left.localeCompare(right)),
    });
  }

  return {
    home: catalog.home.path,
    roots: listedRoots,
  };
}

/**
 * @param {DocumentCatalog} catalog
 * @param {string | null} path
 */
async function findDocument(catalog, path) {
  if (path === catalog.home.path) return Bun.file(catalog.home.source);

  for (const root of catalog.roots) {
    const prefix = `${root.key}/`;
    if (!path?.startsWith(prefix)) continue;

    const requestedRelativePath = path.slice(prefix.length);
    for await (const relativePath of markdownGlob.scan({
      cwd: root.directory,
      onlyFiles: true,
    })) {
      if (relativePath === requestedRelativePath) {
        return Bun.file(join(root.directory, relativePath));
      }
    }

    return undefined;
  }
}

/**
 * @param {{
 *   home: DocumentHome,
 *   baseDirectory: string,
 *   directories: DirectoryDeclaration[],
 * }} sources
 */
export function createDocumentCatalog({ home, baseDirectory, directories }) {
  const roots = directories.map(({ key, path }) => ({
    key,
    label: humanizeKey(key),
    directory: resolveWithExpansion(baseDirectory, path),
  }));

  const catalog = {
    home,
    roots,
    shellRoutes: ["/", ...roots.map(({ key }) => `/${key}/*`)],
  };

  return {
    ...catalog,
    listDocuments: () => listDocuments(catalog),
    findDocument: (path) => findDocument(catalog, path),
  };
}

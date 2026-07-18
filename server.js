import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import index from "./index.html";
import { createDocumentCatalog } from "./src/catalog.js";

const port = Number(Bun.env.PORT ?? 5000);
const cwd = Bun.cwd;

const { values, positionals: commandLineDirectories } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    dirs: { type: "boolean" },
    "add-dirs": { type: "boolean" },
  },
  strict: true,
  allowPositionals: true,
});

if (values.dirs && values["add-dirs"]) {
  throw new Error("--dirs and --add-dirs cannot be used together");
}
if (commandLineDirectories.length && !values.dirs && !values["add-dirs"]) {
  throw new Error("Directories require --dirs or --add-dirs");
}
if ((values.dirs || values["add-dirs"]) && !commandLineDirectories.length) {
  throw new Error("The selected option requires at least one directory");
}

const home = {
  path: "document.md",
  source: join(import.meta.dir, "document.md"),
};

const directories = [
  {
    key: "pages",
    path: "pages",
  },
];

if (!values.dirs) {
  const configPath = resolve(cwd, "markdown.local.json");
  const configFile = Bun.file(configPath);

  if (await configFile.exists()) {
    const config = await configFile.json();
    directories.push(
      ...Object.entries(config.directories ?? {}).map(([key, path]) => ({
        key,
        path,
      })),
    );
  }
}

if (values.dirs || values["add-dirs"]) {
  for (const path of commandLineDirectories) {
    const pathWithoutTrailingSlash = path.replace(/[\\/]+$/, "");
    const directoryName = basename(pathWithoutTrailingSlash);
    const keySource =
      directoryName.toLowerCase() === "docs"
        ? basename(dirname(pathWithoutTrailingSlash))
        : directoryName;
    const key = keySource
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    if (!key) {
      throw new Error(`Could not infer a document root name from: ${path}`);
    }
    directories.push({ key, path });
  }
}

const catalog = createDocumentCatalog({
  home,
  baseDirectory: cwd,
  directories,
});

const serverRoutes = {
  "/api/documents": {
    async GET() {
      return Response.json(await catalog.listDocuments(), {
        headers: { "Cache-Control": "no-store" },
      });
    },
  },
  "/api/document": {
    async GET(request) {
      const path = new URL(request.url).searchParams.get("path");
      const file = await catalog.findDocument(path);

      if (!file) {
        return new Response("Document not found", { status: 404 });
      }

      return new Response(file, {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "text/markdown; charset=utf-8",
        },
      });
    },
  },
};

for (const shellRoute of catalog.shellRoutes) {
  serverRoutes[shellRoute] = index;
}

const server = Bun.serve({
  port,
  development: true,
  routes: serverRoutes,
});

console.log(`Listening on ${server.url}`);

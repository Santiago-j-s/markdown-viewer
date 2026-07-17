import index from "./index.html";

const projectRoot = import.meta.dir;
const markdownGlob = new Bun.Glob("{docs,pages}/**/*.md");

async function documentPaths() {
  const paths = [];

  if (await Bun.file(`${projectRoot}/document.md`).exists()) {
    paths.push("document.md");
  }

  for await (const path of markdownGlob.scan({
    cwd: projectRoot,
    onlyFiles: true,
  })) {
    paths.push(path);
  }

  return paths.sort((left, right) => left.localeCompare(right));
}

Bun.serve({
  port: Number(Bun.env.PORT ?? 5000),
  development: true,
  routes: {
    "/": index,
    "/docs/*": index,
    "/pages/*": index,
    "/api/documents": {
      async GET() {
        return Response.json(await documentPaths(), {
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
    "/api/document": {
      async GET(request) {
        const path = new URL(request.url).searchParams.get("path");
        const availablePaths = new Set(await documentPaths());

        if (!path || !availablePaths.has(path)) {
          return new Response("Document not found", { status: 404 });
        }

        return new Response(Bun.file(`${projectRoot}/${path}`), {
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "text/markdown; charset=utf-8",
          },
        });
      },
    },
  },
});

console.log(`Listening on http://localhost:${Number(Bun.env.PORT ?? 5000)}`);

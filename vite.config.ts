import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname;
const pages = { home: "index.html", projects: "projects.html", experience: "experience.html" } as const;

// Shared nav + footer live in /partials so every page ships them as static HTML (no JS needed to see them).
function partials(): Plugin {
  const read = (name: string) => readFileSync(resolve(root, "partials", `${name}.html`), "utf8");
  return {
    name: "partials",
    transformIndexHtml(html, ctx) {
      const file = basename(ctx.filename);
      const current = (Object.keys(pages) as (keyof typeof pages)[]).find((k) => pages[k] === file);
      const nav = read("nav").replace(
        new RegExp(`data-page="${current}"`),
        `data-page="${current}" aria-current="page"`,
      );
      return html.replace("<!-- @nav -->", nav).replace("<!-- @footer -->", read("footer"));
    },
  };
}

export default defineConfig({
  // Relative base works on both Netlify (domain root) and GitHub Pages (/repo-name/ subpath).
  base: "./",
  plugins: [partials()],
  build: {
    target: "es2022",
    rollupOptions: {
      input: Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, resolve(root, f)])),
    },
  },
});

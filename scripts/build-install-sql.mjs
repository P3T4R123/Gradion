import { readFile, readdir, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

async function migrationPaths(directory) {
  const names = await readdir(new URL(directory, root));
  return names.filter((name) => name.endsWith(".sql")).sort().map((name) => directory + name);
}

const paths = ["db/schema.sql", ...await migrationPaths("db/migrations/"), "db/self-host.sql"];
const sections = await Promise.all(paths.map(async (path) =>
  `-- ${path}\n${(await readFile(new URL(path, root), "utf8")).trim()}`
));

await writeFile(new URL("db/install.sql", root), `-- Gradion: run on a new Supabase project.\nBEGIN;\n\n${sections.join("\n\n")}\n\nCOMMIT;\n`);
console.log("Created db/install.sql");

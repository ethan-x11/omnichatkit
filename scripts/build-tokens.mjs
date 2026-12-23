import { Buffer } from "node:buffer";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { transform } from "lightningcss";

const source = new URL("../src/styles/", import.meta.url);
const dist = new URL("../dist/", import.meta.url);
const tokens = await readFile(new URL("tokens.css", source));
const styles = await readFile(new URL("styles.css", source));

// Tailwind consumes the aliases in tokens.css. Other hosts need just the resolved CSS rules.
const { code } = transform({
  filename: "styles.css",
  code: Buffer.concat([tokens, styles]),
  minify: true,
  visitor: { Rule: { unknown: { theme: () => [] } } },
});

await mkdir(dist, { recursive: true });
await writeFile(new URL("tokens.css", dist), tokens);
await writeFile(new URL("styles.css", dist), code);

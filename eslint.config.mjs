import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const markdownMessage = "Keep raw HTML disabled in Markdown.";
const envMessage = "Read process.env only in src/server. Pass public configuration explicitly.";
const sourceFiles = ["src/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"];

function restrictedModules(client) {
  const patterns = [
    { regex: "^rehype-raw(?:/|$)", message: markdownMessage },
  ];
  if (client) patterns.push({ regex: "^(?:node:)?process$", message: envMessage });

  // no-restricted-imports only covers static import and export declarations.
  const syntax = patterns.map(({ regex, message }) => {
    // ESLint selectors delimit regular expressions with slashes.
    const pattern = regex.replaceAll("/", "\\u002F");
    return {
      selector: [
        `ImportExpression[source.value=/${pattern}/]`,
        `ImportExpression[source.quasis.0.value.cooked=/${pattern}/]`,
        `CallExpression[callee.name="require"][arguments.0.value=/${pattern}/]`,
        `CallExpression[callee.name="require"][arguments.0.quasis.0.value.cooked=/${pattern}/]`,
        `TSExternalModuleReference[expression.value=/${pattern}/]`,
      ].join(", "),
      message,
    };
  });
  if (client) {
    syntax.push({
      selector: 'VariableDeclarator[init.name="globalThis"] > ObjectPattern > Property[key.name="process"]',
      message: envMessage,
    });
  }
  return {
    "no-restricted-imports": ["error", { patterns }],
    "no-restricted-syntax": ["error", ...syntax],
  };
}

export default defineConfig(
  globalIgnores([
    ".agent/**", ".agents/**", ".impeccable/**", ".pnpm-store/**", "temp/**",
    "dist/**", "coverage/**", "playwright-report/**", "test-results/**", "storybook-static/**",
    "src/a2ui/schemas/generated/**",
    // Python only. ESLint stops at the cache folder of pytest when it may not read it.
    "examples/demo/backend/**",
  ]),
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ["scripts/**/*.mjs", "tests/**/*.mjs"],
    languageOptions: { globals: { console: "readonly", process: "readonly", URL: "readonly" } },
  },
  {
    files: sourceFiles,
    rules: restrictedModules(false),
  },
  {
    // The bundler adds "use client" after linting. Shared modules can reach browsers too.
    files: sourceFiles,
    ignores: ["src/server/**"],
    rules: {
      ...restrictedModules(true),
      "no-restricted-globals": ["error", {
        globals: [{ name: "process", message: envMessage }],
        checkGlobalObject: true,
      }],
    },
  },
);

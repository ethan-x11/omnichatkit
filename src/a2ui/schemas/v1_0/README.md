# A2UI v1.0 schema sources

These files are unmodified copies from [google/A2UI at `64e7a9d5`](https://github.com/google/A2UI/tree/64e7a9d541b549ea663b1bf57a92c2e36c04a9b1), distributed under the [Apache License 2.0](../../../../LICENSE).

The six protocol documents retain their names from [specification/v1_0/json](https://github.com/google/A2UI/tree/64e7a9d541b549ea663b1bf57a92c2e36c04a9b1/specification/v1_0/json).
The same directory supplies `dependencies/catalog_definition.json`, which `renderer_capabilities.json` references for inline catalogs.

[catalogs/basic/v1/catalog.json](https://github.com/google/A2UI/blob/64e7a9d541b549ea663b1bf57a92c2e36c04a9b1/catalogs/basic/v1/catalog.json) is stored as `basic_catalog.json`.
Its `$id` and `catalogId` both identify the [Basic Catalog](https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json).
The catalog has 18 components and 14 functions. The shared `common_types.json` defines the `@index` system function.

When updating, take all documents from one revision and preserve their identifiers.
Resolve the catalog's relative `common_types.json` references against the local shared definitions.
Run `pnpm test:unit -- tests/unit/a2ui/schemas.test.ts` to check the documents offline.

## Standalone validators

`pnpm build` runs `pnpm build:schemas` before bundling. It generates the ESM module and declarations in `../generated/`. Both files are local build outputs.

The shared schema provides individual validators for its `$defs`. The Basic Catalog provides validators for the catalog document, a component and a function call. Use `pnpm verify:csp` to scan the generated module and any built JavaScript, then exercise the validators with string-based code generation disabled.

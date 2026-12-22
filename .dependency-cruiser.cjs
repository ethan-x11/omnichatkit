// Guide §4.3. The catalog and the facade live inside lower-layer directories.
const engine = "^src/a2ui/(?!catalog-basic/)";
const catalog = "^src/a2ui/catalog-basic/";
const core = "^src/core/";
const adapters = "^src/adapters/";
const hooks = "^src/hooks/";
const primitives = "^src/(ui|motion)/";
const features = "^src/components/(?!omni-chat/)";
const facade = "^src/(components/omni-chat/|index\\.ts$)";
const server = "^src/server/";
const context = "^src/components/(?!omni-chat/).*[Cc]ontext(\\.types)?\\.tsx?$";

function forbid(name, path, to) {
  return { name, severity: "error", from: { path }, to };
}

function boundary(name, from, allowed) {
  return forbid(name, from, { path: "^src/", pathNot: allowed });
}

module.exports = {
  forbidden: [
    forbid("no-cycles", "^src/", { circular: true }),
    forbid("no-unresolved", "^src/", { couldNotResolve: true }),
    forbid("no-built-imports", "^src/", { path: "^dist/" }),
    forbid("engine-boundary", engine, { pathNot: engine }),
    boundary("core-boundary", [core, adapters], [engine, core, adapters]),
    boundary("hooks-boundary", hooks, [engine, core, hooks, context]),
    forbid("hooks-context-types-only", hooks, { path: context, dependencyTypesNot: ["type-only"] }),
    boundary("primitives-boundary", primitives, [engine, core, primitives]),
    boundary("catalog-boundary", catalog, [engine, core, hooks, primitives, catalog]),
    forbid("primitives-core-types-only", [primitives, catalog], {
      path: core, dependencyTypesNot: ["type-only"],
    }),
    boundary("features-boundary", features, [engine, core, adapters, hooks, primitives, catalog, features]),
    boundary("facade-boundary", facade, [engine, core, adapters, hooks, primitives, catalog, features, facade]),
    boundary("server-boundary", server, [engine, server]),
    forbid("server-engine-runtime", server, {
      path: engine,
      pathNot: "^src/a2ui/(index\\.ts$|validation/|schemas/)",
      dependencyTypesNot: ["type-only"],
    }),
    forbid("server-no-node", server, { dependencyTypes: ["core"] }),
    forbid("universal-no-react", [engine, core, adapters, server], {
      path: "(^|/)node_modules/(@types/)?react(-dom)?(/|$)",
    }),
    {
      name: "hono-server-only",
      severity: "error",
      from: { path: "^src/", pathNot: server },
      to: { path: "(^|/)node_modules/hono/" },
    },
  ],
  options: {
    doNotFollow: { path: "(^|/)node_modules/" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["types", "import", "require", "default"],
    },
  },
};

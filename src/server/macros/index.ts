import { validateAgentToRenderer } from "../../a2ui/schemas/generated/server";
import { isJson } from "../../a2ui/validation/json";
import { isA2UIIdentifier } from "../../a2ui/validation/rules";
import type { A2UIAgentToRendererMessage, A2UIValue, BasicCatalog, Catalog, Component } from "../../a2ui/validation/types";

const basic: BasicCatalog["catalogId"] = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

export interface MacroDefinition {
  name: string;
  /** Defaults to the v1.0 Basic Catalog. */
  catalogId?: string;
  /** JSON Schema properties advertised to the model. */
  properties: Record<string, A2UIValue>;
  required?: readonly string[];
  /** Optional host validator for argument constraints beyond required fields. */
  validate?: (call: Component) => boolean;
  /** Return flat primitives, including a replacement with the original ID. */
  expand: (call: Component, context: { surfaceId: string; catalogId: string }) => readonly Component[];
}

function message(value: unknown): A2UIAgentToRendererMessage {
  if (!isJson(value) || !validateAgentToRenderer(value)) throw new TypeError("Invalid A2UI agent message");
  return value as A2UIAgentToRendererMessage;
}

/** Keep one instance per trusted tenant/session, and discard it when the session ends. */
export class MacroExpander {
  private readonly catalogs = new Map<string, Map<string, MacroDefinition>>();
  private surfaces = new Map<string, string>();

  constructor(definitions: readonly MacroDefinition[]) {
    for (const definition of definitions) {
      const { name, catalogId = basic, properties } = definition;
      if (!catalogId.trim() || !isA2UIIdentifier(name) || name === "Surface" || "component" in properties ||
          !isJson(properties) || definition.required?.some(key => !Object.hasOwn(properties, key))) {
        throw new TypeError("Invalid macro definition");
      }
      const catalog = this.catalogs.get(catalogId) ?? new Map<string, MacroDefinition>();
      if (catalog.has(name)) throw new TypeError("Duplicate macro");
      catalog.set(name, definition);
      this.catalogs.set(catalogId, catalog);
    }
  }

  get surfaceCatalogs(): ReadonlyMap<string, string> {
    return this.surfaces;
  }

  /** Build the inference catalog without changing the renderer's catalog. */
  injectSchemas(catalog: Catalog): Catalog {
    const components = { ...catalog.components };
    for (const [name, macro] of this.catalogs.get(catalog.catalogId) ?? []) {
      if (name in components) throw new TypeError("Macro component name collision");
      components[name] = {
        type: "object", properties: { component: { const: name }, ...macro.properties },
        required: ["component", ...(macro.required ?? [])],
      };
    }
    return { ...catalog, components };
  }

  transformToTransport(input: unknown): A2UIAgentToRendererMessage {
    return this.transformBatch([input])[0] as A2UIAgentToRendererMessage;
  }

  /** Commit state only after every envelope in the frame validates. */
  transformBatch(inputs: readonly unknown[]): A2UIAgentToRendererMessage[] {
    const next = new Map(this.surfaces);
    const result = inputs.map(input => {
      const event = message(input);
      if ("deleteSurface" in event) {
        if (!next.delete(event.deleteSurface.surfaceId)) throw new Error("Unknown surface");
        return event;
      }
      if ("createSurface" in event) {
        const { surfaceId, catalogId = basic } = event.createSurface;
        if (next.has(surfaceId)) throw new Error("Surface already active");
        next.set(surfaceId, catalogId);
      } else if (!("updateComponents" in event)) return event;

      const payload = "createSurface" in event ? event.createSurface : event.updateComponents;
      const { surfaceId, components } = payload;
      const surface = next.get(surfaceId);
      if (!surface) throw new Error("Unknown surface");
      if (!components) return event;

      const lookup = (item: Component) => this.catalogs.get(item["@catalogId"] ?? surface)?.get(item.component);
      const ids = new Set<string>();
      const flat: Component[] = [];
      for (const item of components) {
        const macro = lookup(item);
        let items: readonly Component[] = [item];
        if (macro) {
          if (macro.required?.some(key => !Object.hasOwn(item, key)) || (macro.validate && !macro.validate(item))) {
            throw new TypeError("Invalid macro arguments");
          }
          items = macro.expand(item, { surfaceId, catalogId: item["@catalogId"] ?? surface });
          if (!items.some(child => child.id === item.id)) throw new TypeError("Missing macro root");
        }
        for (const child of items) {
          if (ids.has(child.id) || lookup(child)) throw new TypeError("Duplicate ID or unexpanded macro");
          ids.add(child.id);
          flat.push(child);
        }
      }
      const key = "createSurface" in event ? "createSurface" : "updateComponents";
      return message({ version: "1.0", [key]: { ...payload, components: flat } });
    });
    this.surfaces = next;
    return result;
  }
}

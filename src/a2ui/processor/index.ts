import { CatalogRegistry, type CapabilityOptions } from "../catalog-registry";
import { readDataModel, updateDataModel, type DataModel, type DataModelLimits } from "../data-model/pointer";
import { SurfaceDataModel } from "../data-model/surface";
import { evaluateDynamic, resolve, type Kinds } from "../expressions/evaluate";
import { checkResult, type ValidationResult } from "../expressions/coercion";
import { basicCatalogId, type BasicOptions } from "../functions/basic";
import { auditUser, type BasicNavigation } from "../functions/navigation";
import {
  validateAction, validateAgentToRenderer, validateCheckRule, validateFunctionCall,
  validateRendererDataModel, validateRendererToAgent, type Action, type A2UIAgentToRendererMessage, type A2UIRendererToAgentMessage,
  type CheckRule, type Component, type Dynamic, type FunctionCall,
} from "../validation";
import { ExpressionError, FunctionRouter, type ActionMetadata, type FunctionOptions } from "./functions";
import { reconcile, SurfaceError } from "./graph";
import { secretPaths } from "./secrets";

export interface ProcessorOptions extends DataModelLimits, FunctionOptions, CapabilityOptions {
  /** Supplying a registry restricts custom component and function lookup to its definitions. */
  registry?: CatalogRegistry;
  /** TransportAdapter's optional action channel. Takes precedence over onMessage for events. */
  transport?: {
    sendProtocolEnvelope?(message: A2UIRendererToAgentMessage, metadata: ActionMetadata, signal: AbortSignal): Promise<unknown>;
  };
  maxComponentsPerSurface?: number;
  /** Receives the validation and update time of each message, and the number of rejected messages. */
  telemetry?: {
    startSpan(name: "a2ui.message.validate" | "a2ui.message.apply"): { end(): void } | undefined;
    recordMetric(name: "a2ui.message.validate_ms" | "a2ui.message.apply_ms" | "a2ui.frame.dropped_count", value: number): void;
  };
  onWarning?: (surfaceId: string, missingId: string) => void;
}

export interface A2UISurface {
  readonly catalogId: string;
  readonly sendDataModel: boolean;
  readonly model: SurfaceDataModel;
  readonly signal: AbortSignal;
  readonly root: Readonly<Component> | undefined;
  readonly size: number;
  /** Missing children are deferred until their definition arrives. */
  getComponent(id: string): Readonly<Component> | undefined;
}

/** A surface as it looks now, for storage. JSON.stringify writes componentsById as an object keyed by ID. */
export interface A2UISurfaceState {
  surfaceId: string;
  catalogId: string;
  sendDataModel: boolean;
  /** Password fields are empty. */
  dataModel: DataModel;
  componentsById: ReadonlyMap<string, Component>;
}

type State = ReturnType<typeof reconcile> & { controller: AbortController; surface: A2UISurface; secrets: Set<string> };
type Subscription = { surfaceId: string; id: string | undefined; listener: () => void };

export class A2UIMessageProcessor {
  readonly #states = new Map<string, State>();
  readonly #subscriptions = new Set<Subscription>();
  readonly #options: ProcessorOptions;
  readonly #functions: FunctionRouter;
  readonly #registry: CatalogRegistry;
  readonly #limit: number;

  constructor(options: ProcessorOptions = {}) {
    this.#options = { ...options };
    this.#registry = options.registry ?? new CatalogRegistry();
    this.#functions = new FunctionRouter(options.registry ? {
      ...options, resolveFunction: (id, name) => this.#registry.resolveFunction(id, name),
    } : this.#options);
    this.#limit = options.maxComponentsPerSurface ?? 2000;
    if (!Number.isSafeInteger(this.#limit) || this.#limit < 1) throw new RangeError("Invalid component limit");
  }

  getSurface(surfaceId: string): A2UISurface | undefined {
    return this.#states.get(surfaceId)?.surface;
  }

  /** Copies a surface with everything typed into it, for `restoreSurface`. */
  getSurfaceState(surfaceId: string): A2UISurfaceState | undefined {
    const state = this.#states.get(surfaceId);
    if (!state) return undefined;
    const { nodes, surface: { catalogId, sendDataModel, model } } = state;
    let dataModel = model.getSnapshot() as DataModel;
    for (const path of this.#protect(state)) {
      if (this.#read(dataModel, path) != null) dataModel = updateDataModel(dataModel, { path, value: "" }, this.#options);
    }
    const componentsById = new Map(Array.from(nodes, ([id, { component }]) => [id, component]));
    // JSON.stringify would write a Map as {}.
    Object.defineProperty(componentsById, "toJSON", { value: () => Object.fromEntries(componentsById) });
    return { surfaceId, catalogId, sendDataModel, dataModel: structuredClone(dataModel), componentsById };
  }

  /** Draws a saved surface. Returns false if it is invalid or its ID is in use. The agent is not told. */
  restoreSurface(state: A2UISurfaceState): boolean {
    // Storage can return anything, such as parsed JSON with an object in place of the Map.
    const { surfaceId, catalogId, sendDataModel, dataModel, componentsById: saved } = Object(state) as Partial<A2UISurfaceState>;
    const components = saved && typeof saved === "object" ? saved instanceof Map ? [...saved.values()] : Object.values(saved) : null;
    const message = { version: "1.0", createSurface: {
      surfaceId, catalogId, sendDataModel, dataModel, ...(components?.length !== 0 && { components }) } };
    const restored = validateAgentToRenderer(message) && this.#apply(message, true);
    if (!restored) this.#options.telemetry?.recordMetric("a2ui.frame.dropped_count", 1);
    return restored;
  }

  #read(model: DataModel, path: string) {
    try {
      return readDataModel(model, path, this.#options);
    } catch (error) {
      // The path does not fit the data, so the field shows no value either.
      if (error instanceof TypeError || error instanceof RangeError) return undefined;
      throw error;
    }
  }

  /** Collects password paths. They stay protected after the agent replaces the fields. */
  #protect({ nodes, secrets, surface }: State) {
    const model = surface.model.getSnapshot() as DataModel;
    for (const path of secretPaths(nodes, path => this.#read(model, path))) secrets.add(path);
    return secrets;
  }

  getRendererCapabilities(options?: CapabilityOptions) {
    return this.#registry.getRendererCapabilities({ ...this.#options, ...options });
  }

  resolveComponent(surfaceId: string, id: string) {
    const surface = this.getSurface(surfaceId);
    const component = surface?.getComponent(id);
    if (component && surface) return this.#registry.resolveComponent(component["@catalogId"] ?? surface.catalogId, component.component);
    return undefined;
  }

  #context(surfaceId: string, options?: BasicOptions) {
    const surface = this.getSurface(surfaceId);
    if (!surface) throw new Error("Unknown surface");
    return this.#functions.context(surface, surfaceId, options);
  }

  #report(error: unknown) {
    if (!(error instanceof ExpressionError)) throw error;
    const { functionCallId, code, message } = error;
    this.#options.onMessage?.({ version: "1.0", error: { functionCallId, code, message } });
  }

  async bind<K extends keyof Kinds>(surfaceId: string, kind: K, input: Dynamic<Kinds[K]>, options?: BasicOptions) {
    try {
      return await evaluateDynamic(kind, input, this.#context(surfaceId, options));
    } catch (error) {
      this.#report(error);
      return null;
    }
  }

  async check(surfaceId: string, rule: CheckRule, options?: BasicOptions): Promise<ValidationResult & { functionCallId?: string }> {
    try {
      if (!validateCheckRule(rule)) throw new TypeError("Invalid check rule");
      return checkResult(await resolve(rule.condition, this.#context(surfaceId, options)), rule.message);
    } catch (error) {
      return {
        valid: false, code: "EXPRESSION_ERROR", severity: "error",
        message: error instanceof Error ? error.message : "Expression failed",
        ...(error instanceof ExpressionError && { functionCallId: error.functionCallId }),
      };
    }
  }

  async runAction(
    surfaceId: string, call: FunctionCall, options?: BasicOptions, navigation?: BasicNavigation,
  ): Promise<ReturnType<SurfaceDataModel["read"]>> {
    if (!validateFunctionCall(call)) throw new TypeError("Invalid action call");
    try {
      return await resolve(call, this.#context(surfaceId, options), 0, navigation);
    } catch (error) {
      this.#report(error);
      throw error;
    }
  }

  /** Only an event from the opted-in surface can attach its model to transport metadata. */
  async dispatchAction(
    surfaceId: string, sourceComponentId: string, action: Action, options?: BasicOptions, navigation?: BasicNavigation,
  ): Promise<ReturnType<SurfaceDataModel["read"]>> {
    const surface = this.getSurface(surfaceId);
    const source = surface?.getComponent(sourceComponentId);
    if (!surface || !source || !validateAction(action)) throw new TypeError("Invalid action or source");
    if ("functionCall" in action) return this.runAction(surfaceId, action.functionCall, options, navigation);
    const { transport, onMessage } = this.#options;
    const send = transport?.sendProtocolEnvelope?.bind(transport);
    if (!send && !onMessage) throw new Error("Missing action transport");
    const { name, context = {}, userMessage } = action.event;
    const catalogId = source["@catalogId"] ?? surface.catalogId;
    const ctx = this.#functions.context(surface, surfaceId, options);
    try {
      const message = { version: "1.0", action: {
        name, surfaceId, sourceComponentId, timestamp: new Date().toISOString(),
        ...(catalogId !== surface.catalogId && { catalogId }),
        context: await resolve(context, ctx),
        ...(userMessage !== undefined && { userMessage: await evaluateDynamic("string", userMessage, ctx) }),
      } };
      surface.signal.throwIfAborted();
      if (!validateRendererToAgent(message)) throw new TypeError("Invalid resolved action");
      const metadata: ActionMetadata = { a2uiRendererCapabilities: this.getRendererCapabilities() };
      if (surface.sendDataModel) {
        const model = { version: "1.0", surfaces: { [surfaceId]: structuredClone(surface.model.getSnapshot()) } };
        if (!validateRendererDataModel(model)) throw new TypeError("Invalid renderer data model");
        metadata.a2uiRendererDataModel = model;
      }
      if (navigation) {
        // Like a tool call, an action without its audit record is not sent.
        await auditUser(navigation, "action", JSON.stringify(message.action));
        surface.signal.throwIfAborted();
      }
      if (!send) {
        onMessage?.(message, metadata);
        return;
      }
      const replies = await this.trackCall(surfaceId, send(message, metadata, surface.signal));
      surface.signal.throwIfAborted();
      if (replies === undefined) return;
      if (!Array.isArray(replies) || !replies.every(validateAgentToRenderer)) {
        throw new TypeError("Invalid action reply");
      }
      for (const reply of replies) {
        if (!this.process(reply)) throw new Error("Rejected action reply");
      }
    } catch (error) {
      this.#report(error);
      throw error;
    }
  }

  /** Observe graph commits, optionally for one component. Data bindings subscribe to surface.model. */
  subscribe(surfaceId: string, listener: () => void, id?: string) {
    const subscription = { surfaceId, listener, id };
    this.#subscriptions.add(subscription);
    return () => { this.#subscriptions.delete(subscription); };
  }

  #notify(surfaceId: string, changed?: Set<string>) {
    const errors: unknown[] = [];
    for (const sub of [...this.#subscriptions]) {
      if (sub.surfaceId !== surfaceId || (sub.id && changed && !changed.has(sub.id))) continue;
      try {
        sub.listener();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Surface listener failed");
  }

  /** Bind a pending call to this particular lifetime, even when the surface ID is reused. */
  async trackCall<T>(surfaceId: string, pending: Promise<T>): Promise<T> {
    const signal = this.getSurface(surfaceId)?.signal;
    if (!signal) throw new Error("Unknown surface");
    return new Promise<T>((resolve, reject) => {
      const abort = () => { reject(signal.reason as Error); };
      signal.addEventListener("abort", abort, { once: true });
      void pending.then(resolve, reject).finally(() => { signal.removeEventListener("abort", abort); });
    });
  }

  #remove(surfaceId: string) {
    const state = this.#states.get(surfaceId);
    if (!state) return;
    this.#states.delete(surfaceId);
    state.surface.model.dispose();
    state.controller.abort();
    this.#notify(surfaceId);
  }

  /** Returns false on a rejected wire message. No partial graph is published. */
  process(input: unknown): boolean {
    const valid = this.#timed("validate", () => validateAgentToRenderer(input));
    const accepted = valid ? this.#timed("apply", () => this.#apply(input as A2UIAgentToRendererMessage)) : this.#reject(input);
    if (!accepted) this.#options.telemetry?.recordMetric("a2ui.frame.dropped_count", 1);
    return accepted;
  }

  #timed(phase: "validate" | "apply", run: () => boolean) {
    const { telemetry } = this.#options;
    if (!telemetry) return run();
    const span = telemetry.startSpan(`a2ui.message.${phase}`);
    const start = performance.now();
    try {
      return run();
    } finally {
      span?.end();
      telemetry.recordMetric(`a2ui.message.${phase}_ms`, performance.now() - start);
    }
  }

  #reject(input: unknown) {
    // Only address a wire error when the malformed envelope identifies a surface.
    if (input && typeof input === "object") {
      if ("version" in input && input.version === "1.0" && "callRendererFunction" in input) {
        const request = input.callRendererFunction;
        if (request && typeof request === "object" && "functionCallId" in request && typeof request.functionCallId === "string") {
          this.#functions.invalid(request.functionCallId);
        }
        return false;
      }
      for (const key of ["createSurface", "updateComponents", "updateDataModel", "deleteSurface"]) {
        const payload = (input as Record<string, unknown>)[key];
        if (payload && typeof payload === "object" && "surfaceId" in payload && typeof payload.surfaceId === "string") {
          this.#options.onMessage?.({ version: "1.0", error: {
            surfaceId: payload.surfaceId, code: "VALIDATION_FAILED", path: "/" + key, message: "Invalid surface message",
          } });
          break;
        }
      }
    }
    return false;
  }

  #apply(input: A2UIAgentToRendererMessage, quiet = false): boolean {
    if ("deleteSurface" in input) {
      this.#remove(input.deleteSurface.surfaceId);
      return true;
    }
    if ("agentFunctionResponse" in input) return this.#functions.receive(input.agentFunctionResponse);
    if ("callRendererFunction" in input) {
      const request = input.callRendererFunction;
      const surface = request.surfaceId === undefined ? undefined : this.getSurface(request.surfaceId);
      void this.#functions.render(request, surface);
      return true;
    }

    const payload = "createSurface" in input ? input.createSurface
      : "updateComponents" in input ? input.updateComponents : input.updateDataModel;
    const { surfaceId } = payload;
    const previous = this.#states.get(surfaceId);
    try {
      if ("createSurface" in input && previous) throw new SurfaceError("DUPLICATE_SURFACE", "Surface already active");
      if (!("createSurface" in input) && !previous) throw new SurfaceError("UNKNOWN_SURFACE", "Unknown surface");
      if ("value" in payload && previous) {
        previous.surface.model.update(payload);
        return true;
      }
      const create = "createSurface" in input ? input.createSurface : undefined;
      const model = previous?.surface.model ?? new SurfaceDataModel(create?.dataModel, this.#options);
      const catalogId = previous?.surface.catalogId ?? create?.catalogId ?? basicCatalogId;
      const graph = reconcile(previous?.nodes, "components" in payload ? payload.components : [], catalogId, this.#limit, this.#options.registry);
      const secrets = previous ? this.#protect(previous) : new Set<string>();
      const controller = previous?.controller ?? new AbortController();
      const getComponent = (id: string) => graph.nodes.get(id)?.component;
      const surface = Object.freeze({
        model, catalogId, signal: controller.signal, size: graph.nodes.size, getComponent, root: getComponent("root"),
        sendDataModel: previous?.surface.sendDataModel ?? create?.sendDataModel ?? false,
      });
      this.#states.set(surfaceId, { ...graph, controller, surface, secrets });
    } catch (error) {
      if (!(error instanceof SurfaceError || error instanceof TypeError || error instanceof RangeError)) throw error;
      const code = error instanceof SurfaceError ? error.code : "INVALID_DATA_MODEL";
      if (!quiet) this.#options.onMessage?.({ version: "1.0", error: { code, surfaceId, message: error.message } });
      return false;
    }
    this.#notify(surfaceId, this.#states.get(surfaceId)?.changed);
    return true;
  }

  finishTurn() {
    for (const [surfaceId, state] of this.#states) {
      for (const id of state.missing) this.#options.onWarning?.(surfaceId, id);
    }
  }

  dispose() {
    this.#functions.dispose();
    const errors: unknown[] = [];
    for (const id of [...this.#states.keys()]) {
      try {
        this.#remove(id);
      } catch (error) {
        errors.push(error);
      }
    }
    this.#subscriptions.clear();
    if (errors.length) throw new AggregateError(errors, "Surface disposal failed");
  }
}

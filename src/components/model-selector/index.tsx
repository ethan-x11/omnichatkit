import { Check, ChevronDown, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import * as m from "motion/react-m";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ModelControllerOptions } from "../../core/models/controller";
import type { ModelDefinition, ModelParameters } from "../../core/state/types";
import { useChatStore } from "../../hooks/use-chat-store";
import { useModelSelection } from "../../hooks/use-model-selection";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { useLayoutTokens } from "../../motion/provider";
import { Button, Input, Select } from "../../ui/forms";
import { Command } from "../../ui/navigation";
import { Popover } from "../../ui/overlays";
import { inputModalities } from "../chat-manager/turn";
import { useDiscovery } from "./discovery";

interface Controls {
  model: ModelDefinition;
  parameters: ModelParameters;
  setParameters: (parameters: ModelParameters) => void;
  disabled: boolean;
}

export interface ModelSelectorProps extends Pick<ModelControllerOptions, "switchPolicy"> {
  /** OpenAI-compatible model list. Registered definitions retain their capabilities. */
  modelsEndpoint?: string;
  /** Render content inside the accessible trigger button and command options. */
  renderTrigger?: (model: ModelDefinition | null, open: boolean) => ReactNode;
  renderModelItem?: (model: ModelDefinition, selected: boolean) => ReactNode;
  renderParameterControls?: (controls: Controls) => ReactNode;
}

function Parameters({ model, parameters, setParameters, disabled }: Controls) {
  function number(key: "temperature" | "maxOutputTokens" | "topP", label: string, max: number) {
    const tokens = key === "maxOutputTokens";
    return <label>{label}
      <Input type="number" min={tokens ? 1 : 0} max={max || undefined} step={tokens ? 1 : 0.01}
        onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
        placeholder="Default" defaultValue={parameters[key]}
        onChange={({ currentTarget: input }) => {
          if (input.value && input.validity.valid) setParameters({ [key]: input.valueAsNumber });
        }}
        onBlur={({ currentTarget: input }) => { input.value = String(parameters[key] ?? ""); }} />
    </label>;
  }
  return <fieldset disabled={disabled} data-slot="oc-model-parameters">
    <legend>Parameters</legend>
    {number("temperature", "Temperature", 2)}
    {number("topP", "Top P", 1)}
    {number("maxOutputTokens", "Max output tokens", model.contextWindowTokens)}
    <label>Reasoning effort
      <Select disabled={!model.capabilities.reasoning} value={parameters.reasoningEffort ?? ""}
        onChange={event => {
          const value = event.currentTarget.value;
          if (value === "low" || value === "medium" || value === "high") setParameters({ reasoningEffort: value });
        }}>
        <option disabled value="">{model.capabilities.reasoning ? "Default" : "Unavailable"}</option>
        <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
      </Select>
    </label>
  </fieldset>;
}

function Picker(props: ModelSelectorProps) {
  const { store, transport } = useOmniChat();
  const selection = useModelSelection(props);
  const { activeModel: model, negotiating, effective, parameters, setParameters } = selection;
  const compact = !!props.modelsEndpoint;
  const stream = useChatStore(state => state.stream.abortControllerId);
  const motion = useLayoutTokens();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; stream: string }>();
  const [failed, setFailed] = useState(false);
  const remote = useDiscovery(open ? props.modelsEndpoint : undefined);
  const models = props.modelsEndpoint ? remote.result?.models.map(item =>
    Object.hasOwn(selection.registry, item.id) ? selection.registry[item.id] ?? item : item) : selection.models;

  useLayoutEffect(() => {
    if (open) panel.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
  }, [open, remote.result]);

  function toggle(next: boolean) {
    if (!next) remote.clear();
    setOpen(next);
    setConfirm(undefined);
    setFailed(false);
  }

  async function choose(id: string, confirmAbort = false) {
    setFailed(false);
    setConfirm(undefined);
    try {
      const discovered = props.modelsEndpoint && models?.find(item => item.id === id);
      const result = await selection.switchModel(id, { confirmAbort, ...(discovered && { discovered }) });
      if (result === "confirmation-required" && stream) setConfirm({ id, stream });
      else if (result !== "superseded") toggle(false);
    } catch {
      setFailed(true);
    }
  }

  const supported = effective ?? model?.capabilities;
  const missing = [
    !inputModalities(selection, transport.protocol).some(kind => kind !== "text") && "attachments",
    !model?.capabilities.reasoning && "reasoning",
    !supported?.toolCalling && "tools",
    !supported?.a2uiCatalogIds.length && "A2UI",
    !model?.capabilities.structuredOutputs && "structured output",
  ].filter(Boolean);
  const controls = model && { model, parameters, setParameters, disabled: negotiating || stream !== null };

  return <Popover ref={panel} title={compact ? "Model for this chat" : "Choose a model"}
    align={compact ? "end" : "center"} open={open} onOpenChange={toggle}
    className={compact ? "oc-model-picker oc-model-compact" : "oc-model-picker"}
    headerAction={compact && !confirm ? <Button variant="borderless" aria-label="Refresh models"
      disabled={negotiating || remote.result === undefined} onClick={remote.retry}>
      <RefreshCw size={16} aria-hidden />
    </Button> : undefined}
    trigger={props.renderTrigger?.(model, open) ?? <>
      {!compact && <SlidersHorizontal size={16} aria-hidden />}
      <span title={model?.id}>{(compact ? model?.displayName.split("/").at(-1) : model?.displayName) ?? "Select model"}</span>
      <ChevronDown size={16} aria-hidden />
    </>}>
    <m.div {...motion.popover}>
      {confirm && confirm.stream === stream ? <>
        <p>Stop the current reply and switch to {selection.registry[confirm.id]?.displayName ?? confirm.id}?</p>
        <Button autoFocus variant="borderless" onClick={() => { toggle(false); }}>Cancel</Button>
        <Button onClick={() => {
          // A previous confirmation must never abort a newer run.
          void choose(confirm.id, store.getState().stream.abortControllerId === confirm.stream);
        }}>Stop and switch</Button>
      </> : <>
        {!models ? remote.result === null ?
          <div role="alert">Could not load models. <Button variant="outline" onClick={remote.retry}>Retry</Button></div> :
          <p role="status">Loading models…</p> : !models.length ? <p role="status">No chat models available</p> :
        <div data-slot="oc-model-search">
        {compact && <Search size={18} aria-hidden />}
        <Command label="Search models" placeholder={compact ? "Search models…" : "Search models or providers"} empty="No matching models"
          defaultActiveValue={selection.activeModelId}
          onSelect={id => { void choose(id); }}
          items={models.map(item => {
            const selected = item === model;
            const { displayName, provider, tier, modalities } = item;
            return {
              value: item.id, label: displayName, disabled: negotiating,
              keywords: [item.id, provider, ...modalities, ...(tier ? [tier.latency, tier.cost] : [])],
              content: props.renderModelItem?.(item, selected) ?? (compact ? <>
                <Check size={17} aria-label={selected ? "Current model" : undefined} aria-hidden={!selected} />
                <span title={item.id}>{displayName}</span>
                {remote.result?.defaultModel === item.id && <small>Default</small>}
              </> : <>
                <span><strong>{displayName}</strong>
                  <small>{provider}{tier && <> · {tier.latency} · {tier.cost} cost</>}</small>
                  <small>{modalities.join(" · ")}</small>
                </span>
                {selected && <Check size={18} aria-label="Current model" />}
              </>),
            };
          })} /></div>}
        {remote.result?.warning && <p role="status">{remote.result.warning}</p>}
        {negotiating && <p role="status">{stream ? "Switching after this reply…" : "Checking capabilities…"}</p>}
        {failed && <p role="alert">Could not switch models. Try again.</p>}
        {!compact && model && missing.length > 0 && <p role="status">Unavailable for {model.displayName}: {missing.join(", ")}.</p>}
        {!compact && controls && (props.renderParameterControls?.(controls) ?? <Parameters key={controls.model.id} {...controls} />)}
      </>}
    </m.div>
  </Popover>;
}

export function ModelSelector(props: ModelSelectorProps) {
  const session = useChatStore(state => state.activeSessionId);
  return <div data-slot="oc-model-selector">
    {session === null && !props.modelsEndpoint ? <Button variant="outline" disabled>Start a chat to select a model</Button> :
      <Picker key={JSON.stringify([session, props.modelsEndpoint])} {...props} />}
  </div>;
}

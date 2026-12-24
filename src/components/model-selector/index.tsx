import { Check, ChevronDown, ChevronRight, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import * as m from "motion/react-m";
import { useLayoutEffect, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { useChatStore } from "../../hooks/use-chat-store";
import { useModelSelection } from "../../hooks/use-model-selection";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { useLayoutTokens } from "../../motion/provider";
import { Button, Input, Select } from "../../ui/forms";
import { Command } from "../../ui/navigation";
import { Popover } from "../../ui/overlays";
import { inputModalities } from "../chat-manager/turn";
import type { ModelControls, ModelProperty, ModelSelectorProps } from "../customization";
import { levels, useDiscovery } from "./discovery";

export type { ModelSelectorProps } from "../customization";

function Parameters({ model, parameters, setParameters, disabled, className, hidden }: ModelControls & {
  className?: string | undefined;
  hidden: string[];
}) {
  const { reasoning, reasoningOptions: options = levels } = model.capabilities;
  function number(key: "temperature" | "maxOutputTokens" | "topP", label: string, max: number) {
    if (hidden.includes(key)) return null;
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
  return <fieldset className={className} disabled={disabled} data-slot="oc-model-parameters">
    <legend>Parameters</legend>
    {number("temperature", "Temperature", 2)}
    {number("topP", "Top P", 1)}
    {number("maxOutputTokens", "Max output tokens", model.contextWindowTokens)}
    {!hidden.includes("reasoningEffort") && <label>Reasoning effort
      <Select disabled={!reasoning} value={parameters.reasoningEffort ?? ""}
        onChange={event => {
          const reasoningEffort = options[event.currentTarget.selectedIndex - 1];
          if (reasoningEffort) setParameters({ reasoningEffort });
        }}>
        <option disabled value="">{reasoning ? "Default" : "Unavailable"}</option>
        {options.map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
      </Select>
    </label>}
  </fieldset>;
}

function choices(property: ModelProperty, { contextWindowTokens: limit, capabilities }: ModelControls["model"]) {
  const { key } = property;
  if (!key.trim() || key in Object.prototype || key === "modelId" || key === "prototype") return [];
  return property.options.filter(({ value }) => {
    if (key === "reasoningEffort") return capabilities.reasoning && (capabilities.reasoningOptions ?? levels).some(mode => mode === value);
    if (key === "maxOutputTokens") return typeof value === "number" && Number.isInteger(value) && value > 0 && (!limit || value <= limit);
    if (key === "temperature" || key === "topP") return typeof value === "number" && value >= 0 && value <= (key === "topP" ? 1 : 2);
    return typeof value === "string" || typeof value === "boolean" || Number.isFinite(value);
  });
}

function Picker(props: ModelSelectorProps) {
  const { components: { ModelTrigger, ModelItem, ParameterControls } = {}, classNames: names = {} } = props;
  const { store, transport } = useOmniChat();
  const selection = useModelSelection(props);
  const { activeModel: model, negotiating, effective, parameters, setParameters } = selection;
  const { modelsEndpoint, extraProperties: config } = props;
  const compact = !!modelsEndpoint;
  const stream = useChatStore(state => state.stream.abortControllerId);
  const motion = useLayoutTokens();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; stream: string }>();
  const [failed, setFailed] = useState(false);
  const remote = useDiscovery(open ? modelsEndpoint : undefined);
  const models = compact ? remote.result?.models.map(item =>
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
      const discovered = compact && models?.find(item => item.id === id);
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
  const fields = model && config ? (typeof config === "function" ? config(model) : config).flatMap(property => {
    const options = choices(property, model);
    const selected = options.findIndex(option => option.value === parameters[property.key]);
    return options.length ? [{ ...property, options, selected }] : [];
  }) : [];

  return <Popover ref={panel} title={compact ? "Model for this chat" : "Choose a model"}
    align={compact ? "end" : "center"} open={open} onOpenChange={toggle}
    className={twMerge("oc-model-picker", compact && "oc-model-compact", names.modelPanel)}
    headerAction={compact && !confirm ? <Button variant="borderless" aria-label="Refresh models"
      disabled={negotiating || remote.result === undefined} onClick={remote.retry}>
      <RefreshCw size={16} aria-hidden />
    </Button> : undefined}
    asChild trigger={<button type="button" className={names.modelTrigger}>
      {props.renderTrigger?.(model, open) ?? (ModelTrigger ? <ModelTrigger model={model} open={open} /> : <>
        {!compact && <SlidersHorizontal size={16} aria-hidden />}
        <span title={model?.id}>{(compact ? model?.displayName.split("/").at(-1) : model?.displayName) ?? "Select model"}</span>
        {fields.map(field => field.showInTrigger && field.selected >= 0 &&
          <small key={field.key}> {field.options[field.selected]?.label}</small>)}
        <ChevronDown size={16} aria-hidden />
      </>)}
    </button>}>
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
        <div className={names.modelSearch} data-slot="oc-model-search">
        {compact && <Search size={18} aria-hidden />}
        <Command label="Search models" placeholder={compact ? "Search models…" : "Search models or providers"} empty="No matching models"
          defaultActiveValue={selection.activeModelId}
          onSelect={id => { void choose(id); }}
          items={models.map(item => {
            const selected = item === model;
            const { displayName, provider, tier, modalities } = item;
            return {
              value: item.id, className: names.modelItem, label: displayName, disabled: negotiating,
              keywords: [item.id, provider, ...modalities, ...(tier ? [tier.latency, tier.cost] : [])],
              content: props.renderModelItem?.(item, selected) ?? (ModelItem ?
                <ModelItem model={item} selected={selected} /> : compact ? <>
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
        {fields.length > 0 && <div data-slot="oc-model-properties">
          {fields.map(({ key, label, options, selected }) => <label key={key}>
            {label}
            <small aria-hidden>{options[selected]?.label ?? "Default"}</small>
            <Select aria-label={label} value={selected} disabled={controls?.disabled}
              onChange={event => {
                const option = options[Number(event.currentTarget.value)];
                if (option) setParameters({ [key]: option.value });
              }}>
              <option value={-1} disabled>Default</option>
              {options.map((option, index) => <option key={index} value={index}>{option.label}</option>)}
            </Select>
            <ChevronRight size={15} aria-hidden />
          </label>)}
        </div>}
        {remote.result?.warning && <p role="status">{remote.result.warning}</p>}
        {negotiating && <p role="status">{stream ? "Switching after this reply…" : "Checking capabilities…"}</p>}
        {failed && <p role="alert">Could not switch models. Try again.</p>}
        {!compact && model && missing.length > 0 && <p role="status">Unavailable for {model.displayName}: {missing.join(", ")}.</p>}
        {!compact && controls && (props.renderParameterControls?.(controls) ?? (ParameterControls ?
          <ParameterControls className={names.parameterControls} key={controls.model.id} {...controls} /> :
          <Parameters hidden={fields.map(field => field.key)} className={names.parameterControls} key={controls.model.id} {...controls} />))}
      </>}
    </m.div>
  </Popover>;
}

export function ModelSelector(props: ModelSelectorProps) {
  const session = useChatStore(state => state.activeSessionId);
  return <div className={props.classNames?.modelSelector} data-slot="oc-model-selector">
    {session === null && !props.modelsEndpoint ? <Button variant="outline" disabled>Start a chat to select a model</Button> :
      <Picker key={JSON.stringify([session, props.modelsEndpoint])} {...props} />}
  </div>;
}

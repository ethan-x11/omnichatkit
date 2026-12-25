# Motion components reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

GPU-composited motion primitives and spring tokens exported from `omnichatkit/motion`, built on `motion/react` `LazyMotion` with automatic `prefers-reduced-motion` parity.

## Contents

- [Motion components](#motion-components)
  - [OmniMotionProvider](#omnimotionprovider)
  - [AutoScroll](#autoscroll)
  - [MotionAccordion](#motionaccordion)
  - [RunningStatus](#runningstatus)

## Motion components

Import these components and helpers from `omnichatkit/motion`.

### OmniMotionProvider

Sets the animation preset and scoped `LayoutGroup` boundary for components inside it. `OmniChatProvider` already renders one automatically.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `preset` | `"fluid" \| "snappy" \| "minimal" \| "none"` | `"fluid"` | `fluid` and `snappy` use springs. `minimal` only fades. `none` turns motion off |
| `instanceId` | `string` | Generated | Separates layout animations of two chats |
| `reducedMotion` | `"user"` | `"user"` | Always follows the user's system setting |
| `children` | `ReactNode` | None | Your components |

`useOmniMotion()` returns `{ preset, reducedMotion, instanceId, tokens }` and throws outside the provider. `createMotionTokens(preset, reducedMotion)` computes the same token object without React.

```tsx
import { OmniMotionProvider, useOmniMotion } from "omnichatkit/motion";

function Setting() {
  const { preset, reducedMotion } = useOmniMotion();
  return <p>{preset} motion{reducedMotion ? ", reduced by your system" : ""}</p>;
}

export function OmniMotionProviderExample() {
  return <OmniMotionProvider preset="snappy"><Setting /></OmniMotionProvider>;
}
```

### AutoScroll

Keeps growing content pinned to the bottom while the user is within 48 px of the end. As soon as the user scrolls upward, auto-scroll disengages and reveals a button to jump back to the latest content. Requires `ThemeScope` and `OmniMotionProvider`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `aria-label` | `string` | Required | Name of the scrolling region |
| `children` | `ReactNode` | Required | Content |
| `jumpLabel` | `string` | `"Jump to latest"` | Name of the jump button |
| `showJumpLabel` | `boolean` | `false` | Shows the name beside the arrow |
| `viewportRef` | `RefObject<HTMLDivElement \| null>` | None | The scrolling element |
| `className` | `string` | None | Class for the scrolling element. Use it to set the height |

**Slot:** `oc-auto-scroll`, `oc-viewport` and `oc-jump`. **Accessibility:** the content is a focusable region that you can scroll with the keyboard.

```tsx
import { useState } from "react";
import { AutoScroll, OmniMotionProvider } from "omnichatkit/motion";
import { Button, ThemeScope } from "omnichatkit/ui";

export function AutoScrollExample() {
  const [updates, setUpdates] = useState(["Train 214 departed"]);
  return (
    <ThemeScope>
      <OmniMotionProvider>
        <Button onClick={() => { setUpdates(items => [...items, `Update ${items.length}: on time`]); }}>Add update</Button>
        <AutoScroll aria-label="Live updates">{updates.map(text => <p key={text}>{text}</p>)}</AutoScroll>
      </OmniMotionProvider>
    </ThemeScope>
  );
}
```

### MotionAccordion

Animates content open and closed using CSS `grid-template-rows` without layout thrashing. You provide the trigger button. Content stays mounted and is inert while closed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Required | Whether the content is visible |

It also accepts standard `div` props. **Slot:** `oc-motion-accordion`. **Accessibility:** set `aria-expanded` and `aria-controls` on your button.

```tsx
import { useState } from "react";
import { MotionAccordion } from "omnichatkit/motion";
import { Button, ThemeScope } from "omnichatkit/ui";

export function MotionAccordionExample() {
  const [open, setOpen] = useState(true);
  return (
    <ThemeScope>
      <Button aria-expanded={open} aria-controls="stops" onClick={() => { setOpen(!open); }}>Stops</Button>
      <MotionAccordion open={open} id="stops"><p>Harbour, Bay Point, Lighthouse</p></MotionAccordion>
    </ThemeScope>
  );
}
```

### RunningStatus

An animated activity indicator with a visible status label. Requires `ThemeScope` and `OmniMotionProvider`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | `"Running..."` | Visible text |

**Slot:** `oc-running`. **Accessibility:** has `role="status"`, so the label is announced.

```tsx
import { OmniMotionProvider, RunningStatus } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";

export function RunningStatusExample() {
  return <ThemeScope><OmniMotionProvider><RunningStatus label="Checking seats" /></OmniMotionProvider></ThemeScope>;
}
```

## Related guides

- [Layouts and theming](02-layouts-and-theming.md)
- [UI primitives reference](12-ui-primitives.md)
- [Chat components reference](10-chat-components.md)

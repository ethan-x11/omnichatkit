# UI primitives reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Complete reference for all 29 isolated UI primitives, `ThemeScope`, `MarkdownView`, `VoiceInput`, and `accentSeedStyle` exported from `omnichatkit/ui`.

## Contents

- [UI primitives](#ui-primitives)
  - [ThemeScope](#themescope)
  - [Button](#button)
  - [Input](#input)
  - [Textarea](#textarea)
  - [Select](#select)
  - [Checkbox](#checkbox)
  - [Switch](#switch)
  - [Slider](#slider)
  - [Card](#card)
  - [Badge](#badge)
  - [Alert](#alert)
  - [Avatar](#avatar)
  - [AvatarImage](#avatarimage)
  - [AvatarFallback](#avatarfallback)
  - [Skeleton](#skeleton)
  - [Separator](#separator)
  - [Toast](#toast)
  - [Dialog](#dialog)
  - [Sheet](#sheet)
  - [Drawer](#drawer)
  - [Popover](#popover)
  - [Tooltip](#tooltip)
  - [DropdownMenu](#dropdownmenu)
  - [Command](#command)
  - [Tabs](#tabs)
  - [Collapsible](#collapsible)
  - [ScrollArea](#scrollarea)
  - [MarkdownView](#markdownview)
  - [VoiceInput](#voiceinput)

## UI primitives

Import these components from `omnichatkit/ui`. They require only [`ThemeScope`](#themescope) for their styles. Inside a chat, `OmniChatProvider` already supplies `ThemeScope`.

- Every primitive forwards standard HTML attributes of its underlying element (`className`, `id`, `onClick`, `aria-*`, and React 19 `ref`). The prop tables below document what OmniChatKit adds, and note any components with closed prop sets.
- `asChild` renders your own element with the primitive's styles, behavior, and ref. Pass exactly one child element (for example, an `<a>` inside a `Button`).
- Every primitive sets a stable `data-slot` attribute (`oc-*`) for targeted CSS overrides inside or outside `@layer omnichat`.

### ThemeScope

Applies an OKLCH color theme and optional accent seed to everything inside it. Scopes can be nested.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `theme` | `"light" \| "dark" \| "high-contrast"` | `"light"` | Color theme. Other values throw |
| `seed` | `{ accentHue: number; accentChroma: number }` | Theme accent | Accent color |
| `style` | `CSSProperties` with CSS variables | None | Also accepts `--oc-*` variables |

**Slot:** `[data-omnichat-root][data-theme]`. `accentSeedStyle(seed)` returns the same `--oc-seed-h` and `--oc-seed-c` CSS variables as a `style` object for elements you render yourself.

```tsx
import { Button, Card, ThemeScope } from "omnichatkit/ui";

export function ThemeScopeExample() {
  return (
    <ThemeScope theme="dark" seed={{ accentHue: 155, accentChroma: 0.12 }}>
      <Card>
        <p>Platform 6 is boarding.</p>
        <Button>View seat</Button>
      </Card>
    </ThemeScope>
  );
}
```

### Button

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"primary" \| "outline" \| "borderless"` | `"primary"` | Visual weight |
| `asChild` | `boolean` | `false` | Renders your element instead |
| `children` | `ReactNode` | Required with `asChild` | Button text or icon. With `asChild`, exactly one element |

**Slot:** `oc-button`. **Accessibility:** the default `type` is `button`, so it does not submit a form unless you set `type="submit"`. Give an icon-only button an `aria-label`.

```tsx
import { Button, ThemeScope } from "omnichatkit/ui";

export function ButtonExample() {
  return (
    <ThemeScope>
      <Button onClick={() => { console.log("Saved"); }}>Save trip</Button>
      <Button variant="outline">Compare</Button>
      <Button variant="borderless" asChild><a href="#timetable">Timetable</a></Button>
    </ThemeScope>
  );
}
```

### Input

A native text field. **Slot:** `oc-input`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`, and set `aria-invalid` for errors.

```tsx
import { Input, ThemeScope } from "omnichatkit/ui";

export function InputExample() {
  return <ThemeScope><label>Destination <Input name="destination" placeholder="Kyoto" /></label></ThemeScope>;
}
```

### Textarea

A native multi-line field. **Slot:** `oc-textarea`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`.

```tsx
import { Textarea, ThemeScope } from "omnichatkit/ui";

export function TextareaExample() {
  return <ThemeScope><label>Travel notes <Textarea name="notes" rows={3} /></label></ThemeScope>;
}
```

### Select

A native select with `option` children. **Slot:** `oc-select`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`.

```tsx
import { Select, ThemeScope } from "omnichatkit/ui";

export function SelectExample() {
  return (
    <ThemeScope>
      <label>Class <Select name="class" defaultValue="standard">
        <option value="standard">Standard</option>
        <option value="first">First</option>
      </Select></label>
    </ThemeScope>
  );
}
```

### Checkbox

A native checkbox. **Slot:** `oc-checkbox`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.checked`. **Accessibility:** add a `label`.

```tsx
import { Checkbox, ThemeScope } from "omnichatkit/ui";

export function CheckboxExample() {
  return <ThemeScope><label><Checkbox name="quiet" defaultChecked /> Quiet coach</label></ThemeScope>;
}
```

### Switch

A native checkbox styled and announced as a switch. **Slot:** `oc-switch`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.checked`. **Accessibility:** has `role="switch"`. Add a `label`.

```tsx
import { useState } from "react";
import { Switch, ThemeScope } from "omnichatkit/ui";

export function SwitchExample() {
  const [alerts, setAlerts] = useState(true);
  return (
    <ThemeScope>
      <label><Switch checked={alerts} onChange={event => { setAlerts(event.target.checked); }} /> Delay alerts</label>
    </ThemeScope>
  );
}
```

### Slider

A native range field. **Slot:** `oc-slider`. Set `min`, `max` and `step` as usual.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.valueAsNumber`. **Accessibility:** add a `label`.

```tsx
import { useState } from "react";
import { Slider, ThemeScope } from "omnichatkit/ui";

export function SliderExample() {
  const [budget, setBudget] = useState(60);
  return (
    <ThemeScope>
      <label>Budget: ${budget} <Slider min={20} max={200} step={10} value={budget}
        onChange={event => { setBudget(event.target.valueAsNumber); }} /></label>
    </ThemeScope>
  );
}
```

### Card

A surface for related content. Nested cards alternate their background elevation automatically.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-card`, with `data-elevation="base"` or `"raised"`. **Accessibility:** has no role. Use `asChild` with an `article` or `section` when it needs one.

```tsx
import { Card, ThemeScope } from "omnichatkit/ui";

export function CardExample() {
  return <ThemeScope><Card asChild><article><h3>Coastal Express</h3><p>Departs at 09:00.</p></article></Card></ThemeScope>;
}
```

### Badge

A short label.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"neutral" \| "accent" \| "success" \| "warning" \| "destructive"` | `"neutral"` | Color |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-badge`. **Accessibility:** the text must carry the meaning, not the color alone.

```tsx
import { Badge, ThemeScope } from "omnichatkit/ui";

export function BadgeExample() {
  return <ThemeScope><Badge variant="success">On time</Badge> <Badge variant="warning">Delayed</Badge></ThemeScope>;
}
```

### Alert

A message that needs attention.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"neutral" \| "accent" \| "success" \| "warning" \| "destructive"` | `"neutral"` | Color |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-alert`. **Accessibility:** has `role="alert"`, which interrupts screen readers. Set `role="status"` for messages that are not urgent.

```tsx
import { Alert, ThemeScope } from "omnichatkit/ui";

export function AlertExample() {
  return <ThemeScope><Alert variant="warning" role="status">Platform changed to 4.</Alert></ThemeScope>;
}
```

### Avatar

Holds an image and a fallback. Pair it with [`AvatarImage`](#avatarimage), [`AvatarFallback`](#avatarfallback), or both.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar`.

```tsx
import { Avatar, AvatarFallback, ThemeScope } from "omnichatkit/ui";

export function AvatarExample() {
  return <ThemeScope><Avatar><AvatarFallback>RG</AvatarFallback></Avatar></ThemeScope>;
}
```

### AvatarImage

The image inside an [`Avatar`](#avatar). Appears once loaded.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `alt` | `string` | Required | Text for the image. Use `""` when the name is next to it |
| `onLoadingStatusChange` | `(status) => void` | None | Event. `idle`, `loading`, `loaded` or `error` |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar-image`.

```tsx
import { Avatar, AvatarFallback, AvatarImage, ThemeScope } from "omnichatkit/ui";

const portrait = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#dbe7ff"/><circle cx="20" cy="16" r="7" fill="#3b5bdb"/><path d="M6 40a14 14 0 0 1 28 0" fill="#3b5bdb"/></svg>');

export function AvatarImageExample() {
  return (
    <ThemeScope>
      <Avatar><AvatarImage src={portrait} alt="Rail guide" /><AvatarFallback>RG</AvatarFallback></Avatar>
    </ThemeScope>
  );
}
```

### AvatarFallback

Shown inside an [`Avatar`](#avatar) while the image loads or if loading fails.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `delayMs` | `number` | None | Wait before showing, to avoid a flash |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar-fallback`.

```tsx
import { Avatar, AvatarFallback, AvatarImage, ThemeScope } from "omnichatkit/ui";

export function AvatarFallbackExample() {
  return (
    <ThemeScope>
      <Avatar>
        <AvatarImage src="data:image/png;base64,broken" alt="Rail guide" />
        <AvatarFallback delayMs={200}>RG</AvatarFallback>
      </Avatar>
    </ThemeScope>
  );
}
```

### Skeleton

A placeholder for content that is loading. Set dimensions via `style` or `className`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-skeleton`. **Accessibility:** always hidden from assistive technology. Announce loading on the parent.

```tsx
import { Skeleton, ThemeScope } from "omnichatkit/ui";

export function SkeletonExample() {
  return (
    <ThemeScope>
      <div role="status" aria-label="Loading departures" style={{ display: "grid", gap: 8 }}>
        <Skeleton style={{ width: "60%", height: 20 }} />
        <Skeleton style={{ height: 48 }} />
      </div>
    </ThemeScope>
  );
}
```

### Separator

A dividing line between groups.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction |
| `decorative` | `boolean` | `false` | Hides the line from assistive technology |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-separator`.

```tsx
import { Separator, ThemeScope } from "omnichatkit/ui";

export function SeparatorExample() {
  return <ThemeScope><p>Outbound: 09:00</p><Separator /><p>Return: 17:30</p></ThemeScope>;
}
```

### Toast

A temporary status notification. Without `open`, it displays immediately and dismisses itself automatically.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The toast closed |
| `duration` | `number` | `5000` | Milliseconds on screen. `0` keeps it open |
| `dismissLabel` | `string` | `"Dismiss notification"` | Name of the close button |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-toast`. You choose the position with CSS. **Accessibility:** has `role="status"`. The timer pauses while the pointer or focus is inside, and Escape closes it.

```tsx
import { useState } from "react";
import { Button, ThemeScope, Toast } from "omnichatkit/ui";

export function ToastExample() {
  const [open, setOpen] = useState(false);
  return (
    <ThemeScope>
      <Button onClick={() => { setOpen(true); }}>Save trip</Button>
      <Toast open={open} onOpenChange={setOpen}>Trip saved</Toast>
    </ThemeScope>
  );
}
```

### Dialog

A focus-trapped modal window. `Dialog`, `Sheet`, `Drawer` and `Popover` accept only the props listed below. The trigger renders as a plain button unless you pass `asChild` with a styled trigger element.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `asChild` | `boolean` | `false` | Uses your `trigger` element as the button |
| `title` | `string` | Required | Heading and accessible name |
| `description` | `string` | None | Text below the heading |
| `children` | `ReactNode` | None | Content |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `closeLabel` | `string` | `"Close"` | Name of the close button |
| `headerAction` | `ReactNode` | Close button | Replaces the close button |
| `className`, `style` | Standard | None | Applied to the panel |
| `ref` | `Ref<HTMLDialogElement>` | None | The panel |

**Slot:** `oc-dialog`. **Accessibility:** traps focus, closes with Escape or a click outside, and returns focus to the trigger.

```tsx
import { useState } from "react";
import { Button, Dialog, ThemeScope } from "omnichatkit/ui";

export function DialogExample() {
  const [open, setOpen] = useState(false);
  return (
    <ThemeScope>
      <Dialog asChild trigger={<Button variant="outline">Cancel trip</Button>} title="Cancel this trip?"
        description="Your seat will be released." open={open} onOpenChange={setOpen}>
        <Button onClick={() => { setOpen(false); }}>Cancel trip</Button>
      </Dialog>
    </ThemeScope>
  );
}
```

### Sheet

A modal side panel on the left or right.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `side` | `"left" \| "right"` | `"right"` | Side of the screen |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style`, `ref` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-sheet`. **Accessibility:** same as `Dialog`.

```tsx
import { Button, Sheet, ThemeScope } from "omnichatkit/ui";

export function SheetExample() {
  return (
    <ThemeScope>
      <Sheet asChild trigger={<Button variant="outline">Trip details</Button>} title="Trip details">
        <p>Central to Bay Point, 85 minutes.</p>
      </Sheet>
    </ThemeScope>
  );
}
```

### Drawer

A bottom modal drawer with an optional drag handle to dismiss.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style`, `ref` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-drawer`. **Accessibility:** same as `Dialog`. The drag handle is optional, and the close button and Escape do the same.

```tsx
import { Button, Drawer, ThemeScope } from "omnichatkit/ui";

export function DrawerExample() {
  return (
    <ThemeScope>
      <Drawer asChild trigger={<Button variant="outline">Filters</Button>} title="Filter departures">
        <p>Show direct trains only.</p>
      </Drawer>
    </ThemeScope>
  );
}
```

### Popover

A floating panel anchored beside its trigger without blocking the rest of the page.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `align` | `"center" \| "end"` | `"center"` | Alignment with the trigger |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `ref` | `Ref<HTMLDivElement>` | None | The panel |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-popover`. **Accessibility:** moves focus into the panel. Escape, a click outside or leaving with Tab closes it.

```tsx
import { Button, Popover, ThemeScope } from "omnichatkit/ui";

export function PopoverExample() {
  return (
    <ThemeScope>
      <Popover asChild trigger={<Button variant="outline">Fare rules</Button>} title="Fare rules">
        <p>Refundable until departure.</p>
      </Popover>
    </ThemeScope>
  );
}
```

### Tooltip

A brief hint shown on hover or focus. Avoid placing essential information or interactive controls inside it.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Element that the hint describes |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `children` | `ReactNode` | None | The hint |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `className`, `style` | Standard | None | Applied to the hint |
| `ref` | `Ref<HTMLDivElement>` | None | The hint |

**Slot:** `oc-tooltip`. **Accessibility:** has `role="tooltip"` and describes the trigger. Escape closes it.

```tsx
import { Button, ThemeScope, Tooltip } from "omnichatkit/ui";

export function TooltipExample() {
  return (
    <ThemeScope>
      <Tooltip asChild trigger={<Button variant="outline">Platform 6</Button>}>
        Allow three minutes to walk there.
      </Tooltip>
    </ThemeScope>
  );
}
```

### DropdownMenu

A keyboard-navigable menu of actions.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button |
| `items` | `readonly CommandItem[]` | Required | `{ value, label, content?, icon?, disabled?, className? }` |
| `onSelect` | `(value: string) => void` | Required | Event. The user chose an item |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `className`, `style` | Standard | None | Applied to the menu |
| `ref` | `Ref<HTMLDivElement>` | None | The menu |

**Slot:** `oc-dropdown-menu`. **Accessibility:** a `menu` with arrow keys, Home, End, Escape and type-ahead.

```tsx
import { useState } from "react";
import { DropdownMenu, ThemeScope } from "omnichatkit/ui";

export function DropdownMenuExample() {
  const [choice, setChoice] = useState("None");
  return (
    <ThemeScope>
      <DropdownMenu trigger="Trip actions" onSelect={setChoice} items={[
        { value: "Share", label: "Share" },
        { value: "Refund", label: "Request refund", disabled: true },
      ]} />
      <p>Last action: {choice}</p>
    </ThemeScope>
  );
}
```

### Command

A filterable command palette / listbox.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | Required | Accessible name |
| `items` | `readonly CommandItem[]` | Required | `{ value, label, keywords?, content?, icon?, disabled?, className? }` |
| `onSelect` | `(value: string) => void` | Required | Event. The user chose an item |
| `placeholder` | `string` | None | Placeholder of the search field |
| `defaultActiveValue` | `string \| null` | First item | Item that is active at first |
| `empty` | `ReactNode` | `"No results"` | Shown when nothing matches |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-command`. **Accessibility:** a labeled search field and `listbox`. Arrow keys move and Enter selects.

```tsx
import { useState } from "react";
import { Command, ThemeScope } from "omnichatkit/ui";

export function CommandExample() {
  const [city, setCity] = useState("None");
  return (
    <ThemeScope>
      <Command label="Find a city" placeholder="Search cities" onSelect={setCity} items={[
        { value: "Kyoto", label: "Kyoto", keywords: ["Japan"] },
        { value: "Vienna", label: "Vienna", keywords: ["Austria"] },
      ]} />
      <p>Selected: {city}</p>
    </ThemeScope>
  );
}
```

### Tabs

Tabbed panels sharing one container. All panels remain mounted to preserve local state across switches.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | Required | Accessible name of the tab list |
| `items` | `readonly TabItem[]` | Required | `{ value, title, content, disabled? }`. Values must be unique |
| `value` | `string` | Uncontrolled | Selected tab |
| `defaultValue` | `string` | First enabled tab | Initial tab |
| `onValueChange` | `(value: string) => void` | None | Event. The user chose a tab |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction of the tab list |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-tabs`. **Accessibility:** arrow keys, Home and End select a tab.

```tsx
import { Tabs, ThemeScope } from "omnichatkit/ui";

export function TabsExample() {
  return (
    <ThemeScope>
      <Tabs label="Trip" items={[
        { value: "outbound", title: "Outbound", content: <p>09:00 from Central.</p> },
        { value: "return", title: "Return", content: <p>17:30 from Bay Point.</p> },
      ]} />
    </ThemeScope>
  );
}
```

### Collapsible

A disclosure toggle whose content remains mounted. Takes only the props listed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button |
| `children` | `ReactNode` | None | Content to show or hide |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `disabled` | `boolean` | `false` | Disables the button |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `className`, `style` | Standard | None | Applied to the content |
| `ref` | `Ref<HTMLButtonElement>` | None | The button |

**Slot:** `oc-collapsible` and `oc-collapsible-content`. **Accessibility:** the button has `aria-expanded`.

```tsx
import { Collapsible, ThemeScope } from "omnichatkit/ui";

export function CollapsibleExample() {
  return <ThemeScope><Collapsible trigger="Luggage rules"><p>Two bags per passenger.</p></Collapsible></ThemeScope>;
}
```

### ScrollArea

A scrollable viewport with styled scrollbars. Constrain its height or width using `style` or `className`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `orientation` | `"vertical" \| "horizontal" \| "both"` | `"vertical"` | Scroll direction |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-scroll-area`. **Accessibility:** can be focused and scrolled with the keyboard. Add an `aria-label`, which also makes it a `region`.

```tsx
import { ScrollArea, ThemeScope } from "omnichatkit/ui";

export function ScrollAreaExample() {
  return (
    <ThemeScope>
      <ScrollArea aria-label="Departures" style={{ maxHeight: 120 }}>
        {Array.from({ length: 12 }, (_, hour) => <p key={hour}>{hour + 8}:00 from platform {hour % 6 + 1}</p>)}
      </ScrollArea>
    </ThemeScope>
  );
}
```

### MarkdownView

Renders sanitized GitHub Flavored Markdown (tables, task lists, strikethrough, autolinks) with raw HTML disabled and links restricted to `http:`, `https:` and `mailto:`. The parser is lazy-loaded on first use, so wrap it in `Suspense`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `string` | Required | Markdown text |
| `streaming` | `boolean` | `false` | Set while text is being appended. Set it back to `false` at the end |

**Slot:** `oc-markdown-view`. **Accessibility:** headings keep the levels in the text, so choose levels that fit your page.

```tsx
import { Suspense } from "react";
import { MarkdownView, ThemeScope } from "omnichatkit/ui";

export function MarkdownViewExample() {
  return (
    <ThemeScope>
      <Suspense fallback={<p>Loading…</p>}>
        <MarkdownView>{"| Train | Platform |\n| --- | --- |\n| Coastal Express | **6** |"}</MarkdownView>
      </Suspense>
    </ThemeScope>
  );
}
```

### VoiceInput

A Web Speech API dictation button. In a chat, pass it to the [`voiceInput`](03-sessions-and-models.md#add-voice-input) prop. Takes only the props listed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `insertText` | `(transcript: string) => void` | Required | Event. Receives the recognized text |
| `showLabel` | `boolean` | `false` | Shows "Listening" beside the animation |
| `className` | `string` | None | Class for the control |

**Slot:** `oc-voice-input`. **Accessibility:** the button's name and a status message follow the recording state. Errors are announced.

```tsx
import { useState } from "react";
import { Input, ThemeScope, VoiceInput } from "omnichatkit/ui";

export function VoiceInputExample() {
  const [text, setText] = useState("");
  return (
    <ThemeScope>
      <label>Destination <Input value={text} onChange={event => { setText(event.target.value); }} /></label>
      <VoiceInput insertText={setText} showLabel />
    </ThemeScope>
  );
}
```

## Related guides

- [Layouts and theming](02-layouts-and-theming.md)
- [Motion components reference](13-motion.md)
- [Chat components reference](10-chat-components.md)

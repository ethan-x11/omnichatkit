# A2UI Basic Catalog reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Complete schema, dynamic binding, function, React usage, styling, and JSON example reference for all 18 [A2UI](https://a2ui.org/) v1.0 Basic Catalog components and 15 built-in renderer functions exported from `omnichatkit/a2ui/catalog-basic`.

## Contents

- [A2UI Basic Catalog](#a2ui-basic-catalog)
  - [Common fields](#common-fields)
  - [Basic functions](#basic-functions)
  - [Dates and time zones](#dates-and-time-zones)
  - [Use a Basic component in React](#use-a-basic-component-in-react)
  - [Style Basic components](#style-basic-components)
  - [BasicCatalogContext](#basiccatalogcontext)
  - [Text (A2UI)](#text-a2ui)
  - [Image (A2UI)](#image-a2ui)
  - [Icon (A2UI)](#icon-a2ui)
  - [Video (A2UI)](#video-a2ui)
  - [AudioPlayer (A2UI)](#audioplayer-a2ui)
  - [Row (A2UI)](#row-a2ui)
  - [Column (A2UI)](#column-a2ui)
  - [List (A2UI)](#list-a2ui)
  - [Card (A2UI)](#card-a2ui)
  - [Tabs (A2UI)](#tabs-a2ui)
  - [Modal (A2UI)](#modal-a2ui)
  - [Divider (A2UI)](#divider-a2ui)
  - [Button (A2UI)](#button-a2ui)
  - [TextField (A2UI)](#textfield-a2ui)
  - [CheckBox (A2UI)](#checkbox-a2ui)
  - [ChoicePicker (A2UI)](#choicepicker-a2ui)
  - [Slider (A2UI)](#slider-a2ui)
  - [DateTimeInput (A2UI)](#datetimeinput-a2ui)

## A2UI Basic Catalog

These 18 components are available to agents by default without registering a custom catalog. Their canonical catalog ID is `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`, which is also the default `catalogId` for every surface.

An agent specifies a component by name in the `component` field. Each JSON example below is a complete A2UI v1.0 message you can emit directly as the `value` of an AG-UI `CUSTOM` (`name: "a2ui"`) event, an A2A `application/a2ui+json` data part, or an MCP surface payload.

### Common fields

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | Required | Unique within the surface. The entry point is `root` |
| `component` | `string` | Required | Component name |
| `weight` | `number` | None | Share of the free space in a parent `Row` or `Column` |
| `@accessibility` | Object | None | `label`, `description`, `hidden` and `live` (`off`, `polite` or `assertive`) |
| `@checks` | Array | None | `{ condition, message }` rules on buttons and inputs. A failed rule shows its message and disables a button |
| `@catalogId` | `string` | Surface catalog | Catalog of this component |
| `@metadata` | Object | None | Extension data. Not displayed |

In the tables below, a dynamic type such as "Dynamic string" accepts a literal JSON value, a data binding `{ "@path": "/city" }`, or a function call `{ "@call": "formatString", "args": {…} }`. Interactive inputs require a `@path` binding to be editable. Inside a `ChildList` template, a path without a leading slash resolves relative to the current list item.

### Basic functions

| Function | Arguments | Result |
| --- | --- | --- |
| `formatString` | `value` | Text with `${/path}` and `${name(arg: value)}` replaced |
| `formatNumber` | `value`, `decimals`, `grouping` | Number in the user's locale |
| `formatCurrency` | `value`, `currency`, `decimals`, `grouping` | Amount with an ISO currency code |
| `formatDate` | `value`, `format` | Date with a pattern such as `EEEE, d MMMM yyyy` or `h:mm a`. [Time zones](#dates-and-time-zones) |
| `pluralize` | `value`, `zero`, `one`, `two`, `few`, `many`, `other` | The text for a count |
| `required` | `value` | Check: not empty |
| `regex` | `value`, `pattern` | Check: matches. Patterns that could run too long are rejected |
| `length` | `value`, `min`, `max` | Check: length of text or a list |
| `numeric` | `value`, `min`, `max` | Check: number in range |
| `email` | `value` | Check: valid address |
| `and`, `or` | `values` | Combined condition |
| `not` | `value` | Opposite condition |
| `openUrl` | `url` | Opens an HTTP(S) page in a new tab. Only as a button's `functionCall` |
| `@index` | `offset` | Position of the current item in a list template |

### Dates and time zones

`formatDate` and `DateTimeInput` show an ISO 8601 date and time exactly as the agent wrote it, like A2UI's official renderers. The same value therefore reads the same in the field and in the text, for every user.

| Value | Every user sees |
| --- | --- |
| `2027-03-14T19:00:00Z` | 14 March, 7:00 PM |
| `2027-03-14T19:00:00+05:30` | 14 March, 7:00 PM |
| `2027-03-14` | 14 March |

To show a moment in the user's own time, send the time with the user's UTC offset, or pass `formatDate` a number: milliseconds since 1970, such as `1805050800000`. Only numbers are converted to the time zone of the user's device.

### Use a Basic component in React

Agents typically drive these components via JSON messages, but you can also import any of them directly from `omnichatkit/a2ui/catalog-basic`. React props match the schema fields below with a few React-only additions:

- Text, media, and icon components need only `ThemeScope`. Interactive inputs and `Button` require `processor` and `surfaceId`.
- Layout components require `renderChild(id)` to render child component IDs.
- `Image`, `Video` and `AudioPlayer` also accept `urlPolicy(url)` (returning `false` blocks a source) and `allowSvg` for SVG data URLs. `Video` accepts `captions` as `{ url, language, label }`. `Row` and `Column` accept `gap` in pixels. `Modal` accepts `title` and `triggerAsChild`. Agents cannot set these React-only props over the wire.

```tsx
import { Icon, Text } from "omnichatkit/a2ui/catalog-basic";
import { ThemeScope } from "omnichatkit/ui";

export function BasicComponentsInReact() {
  return (
    <ThemeScope>
      <Icon name="locationOn" />
      <Text text="**Platform 6** is on your left." />
    </ThemeScope>
  );
}
```

### Style Basic components

Surfaces follow the active chat theme. Your app can restyle every part with CSS variables, class names or CSS selectors. Agents cannot send classes or styles.

**CSS variables** change all surfaces at once. Set them on `[data-omnichat-root]` in your own stylesheet:

```css
[data-omnichat-root] {
  --oc-a2ui-card-radius: 0.5rem;
  --oc-a2ui-card-shadow: none;
}
```

| Variable | Default | Use |
| --- | --- | --- |
| `--oc-a2ui-card-bg`, `--oc-a2ui-card-nested-bg` | Raised surface, surface | Background of a card, and of a card inside a card |
| `--oc-a2ui-border` | By theme | Card, divider, tab and player lines |
| `--oc-a2ui-fill` | By theme | Default button, player and slider track background |
| `--oc-a2ui-card-radius`, `--oc-a2ui-card-padding`, `--oc-a2ui-card-shadow` | `1rem`, `1.25rem`, by theme | Card shape. Nested cards are more compact and have no shadow |
| `--oc-a2ui-gap` | `.75rem` | Space between items in a `Row`, `Column` or `List` |
| `--oc-a2ui-control-height`, `--oc-a2ui-control-radius` | `2.5rem`, `.625rem` | Buttons and inputs |
| `--oc-a2ui-icon-size` | `1.25rem` | `Icon` |
| `--oc-a2ui-title-weight` | `600` | Weight of [inferred titles](#inferred-titles) |
| `--oc-a2ui-text-width` | `65ch` | Longest line of text |
| `--oc-a2ui-list-height` | `20rem` | Height at which a `List` starts to scroll |
| `--oc-a2ui-min-width`, `--oc-a2ui-max-width` | `20rem`, `100%` | A card is as wide as its content, between these limits |

**Class names** suit Tailwind CSS and CSS modules. Pass `a2uiClassNames` to `OmniChat`, `A2UICanvas` or the `OmniChatProvider` config. A string styles the root, and an object reaches parts. On `A2UICanvas`, an entry replaces the provider's entry for the same component.

```tsx
import { OmniChat, type A2UIClassNames } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const a2uiClassNames: A2UIClassNames = {
  Card: "rounded-none shadow-none",
  TextField: { root: "gap-1", label: "text-xs", input: "h-12", error: "italic" },
};

export function BrandedSurfaces() {
  return <OmniChat transport={transport} a2uiClassNames={a2uiClassNames} />;
}
```

> [!IMPORTANT]
> Tailwind utilities only win when their layer comes after `omnichat`. See [Tailwind CSS](02-layouts-and-theming.md#theming) for the order.

**Selectors** match `data-a2ui`, which holds the component name, or a part's `data-slot`. The library's rules are in a cascade layer, so your unlayered rules win without `!important`.

```css
[data-a2ui="Card"] { border-radius: 0; }
[data-a2ui="ChoicePicker"] [data-slot="oc-chip"] { text-transform: uppercase; }
```

| Component | Root slot | Class name parts, besides `root` and `error` |
| --- | --- | --- |
| `Text` | `oc-markdown-view` | None |
| `Image` | `oc-image` | `image`: `oc-catalog-image` |
| `Icon` | `oc-icon` | None |
| `Video` | `oc-video` | None |
| `AudioPlayer` | `oc-audio` | `title`: `oc-audio-title`, `player`: `oc-audio-player` |
| `Row`, `Column` | `oc-row`, `oc-column` | `item`: `oc-item`, the box around each child |
| `List` | `oc-scroll-area` | `list`: `oc-list`, `item`: `oc-list-item` |
| `Card` | `oc-card` | None |
| `Tabs` | `oc-tabs` | `list`: `oc-tab-list`, `tab`: `oc-tab`, `indicator`: `oc-tab-indicator`, `panel`: `oc-tab-panel` |
| `Modal` | `oc-dialog` | `content`: `oc-modal-content` |
| `Divider` | `oc-separator` | None |
| `Button` | `oc-button` | `spinner`, shown while its action runs |
| `TextField`, `Slider`, `DateTimeInput` | `oc-field` | `label`: `oc-field-label`, `input`: `oc-input`, `oc-textarea` or `oc-slider` |
| `CheckBox` | `oc-field` | `label`: `oc-choice-label`, `input`: `oc-checkbox` |
| `ChoicePicker` | `oc-field` | `label`: `oc-field-label`, `filter`: `oc-input`, `options`: `oc-options`, `option`: `oc-choice` or `oc-chip`, `input`: `oc-checkbox` or `oc-radio` |

`error` is the `oc-field-error` message of a failed check. Style the button that opens a `Modal` through the component used as its trigger. When that is not a `Button`, the wrapper matches `[data-a2ui="ModalTrigger"]`.

A few values stay inline because they change with the data or are animated. These are the item positions of a list with over 100 items, the opacity and movement of panels, and `--oc-*` properties that hold a weight, gap, card depth or slider position. The browser draws the controls inside `Video` and `AudioPlayer`, so only their frame can be styled.

#### Inferred titles

A2UI text is either `body` or `caption`, so agents often send a name and its details with nothing to tell them apart. The stylesheet makes body text semibold in two places: directly above a caption in a `Column`, and as the first text in a card that has no heading. Set `--oc-a2ui-title-weight: inherit` to turn this off.

### BasicCatalogContext

A React context provided to custom catalog components rendered inside a surface. It exposes `{ processor, surfaceId, surface, renderChild, template }` (`template` is set inside list templates), and is `null` outside a surface. See [Add a custom catalog](05-a2ui-surfaces.md#add-a-custom-catalog).

`basicCatalog` is the compiled `CatalogDefinition` for the Basic Catalog. Pass it to `new CatalogRegistry([basicCatalog])` when using the [A2UI engine](15-core-and-a2ui-engine.md#a2ui-engine) outside `OmniChatProvider`.

### Text (A2UI)

Text with sanitized inline formatting and headings.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | Dynamic string | Required | Text to show |
| `variant` | `"body" \| "caption"` | `"body"` | Normal or small text |

`text` supports Markdown headings up to level 5, bold, italic, inline code and strikethrough. Links, images and raw HTML render as plain text.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "text-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["title", "details"] },
      { "id": "title", "component": "Text", "text": "## Coastal Express" },
      { "id": "details", "component": "Text", "text": "Departs at **09:00**", "variant": "caption" }
    ]
  }
}
```

### Image (A2UI)

An image constrained to a semantic aspect ratio and size.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:image` address |
| `description` | Dynamic string | None | Alternative text |
| `variant` | `"icon" \| "avatar" \| "smallFeature" \| "mediumFeature" \| "largeFeature" \| "header"` | `"mediumFeature"` | Size and shape |
| `fit` | `"contain" \| "cover" \| "fill" \| "none" \| "scaleDown"` | `"fill"` | How the image fills the shape |

**Accessibility:** always send `description`, unless the image is decorative. A blocked or broken image is not shown. SVG data URLs are blocked by default.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "image-example",
    "components": [
      { "id": "root", "component": "Image", "url": "/media/dusk.png", "description": "Train crossing a viaduct at dusk", "variant": "mediumFeature", "fit": "cover" }
    ]
  }
}
```

### Icon (A2UI)

One of the 60 standard Basic Catalog icons or a custom 24x24 SVG path.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | Icon name, `{ "svgPath": "…" }` or a binding | Required | Icon to show |

Names: `accountCircle`, `add`, `arrowBack`, `arrowForward`, `attachFile`, `calendarToday`, `call`, `camera`, `check`, `close`, `delete`, `download`, `edit`, `event`, `error`, `fastForward`, `favorite`, `favoriteOff`, `folder`, `help`, `home`, `info`, `locationOn`, `lock`, `lockOpen`, `mail`, `menu`, `moreVert`, `moreHoriz`, `notificationsOff`, `notifications`, `pause`, `payment`, `person`, `phone`, `photo`, `play`, `print`, `refresh`, `rewind`, `search`, `send`, `settings`, `share`, `shoppingCart`, `skipNext`, `skipPrevious`, `star`, `starHalf`, `starOff`, `stop`, `upload`, `visibility`, `visibilityOff`, `volumeDown`, `volumeMute`, `volumeOff`, `volumeUp`, `warning`.

`svgPath` draws an SVG path in a 24 by 24 viewBox. **Accessibility:** icons are hidden from assistive technology unless `@accessibility.label` is set.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "icon-example",
    "components": [
      { "id": "root", "component": "Row", "children": ["icon", "label"], "align": "center" },
      { "id": "icon", "component": "Icon", "name": "locationOn" },
      { "id": "label", "component": "Text", "text": "Platform 6" }
    ]
  }
}
```

### Video (A2UI)

A video player with native controls.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:video` address |
| `posterUrl` | Dynamic string | None | Image shown before playback |

**Accessibility:** set `@accessibility.label`. Your app can add captions as described in [Use a Basic component in React](#use-a-basic-component-in-react).

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "video-example",
    "components": [
      { "id": "root", "component": "Video", "url": "/media/crossing.webm", "@accessibility": {"label": "Train crossing the viaduct"} }
    ]
  }
}
```

### AudioPlayer (A2UI)

An audio player with native controls.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:audio` address |
| `description` | Dynamic string | None | Title or summary, shown above the player and used as its accessible name |

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "audio-example",
    "components": [
      { "id": "root", "component": "AudioPlayer", "url": "/media/chime.wav", "description": "Departure chime" }
    ]
  }
}
```

### Row (A2UI)

Places children horizontally side by side.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `justify` | `"start" \| "center" \| "end" \| "stretch" \| "spaceBetween" \| "spaceAround" \| "spaceEvenly"` | `"start"` | Horizontal distribution |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Vertical alignment |

A row does not wrap, unless it only holds buttons. Set `weight` on a child to let it grow. **Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "row-example",
    "components": [
      { "id": "root", "component": "Row", "children": ["from", "to"], "justify": "spaceBetween", "align": "center" },
      { "id": "from", "component": "Text", "text": "**Central** 09:00" },
      { "id": "to", "component": "Text", "text": "**Bay Point** 10:25" }
    ]
  }
}
```

### Column (A2UI)

Stacks children vertically.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `justify` | `"start" \| "center" \| "end" \| "stretch" \| "spaceBetween" \| "spaceAround" \| "spaceEvenly"` | `"start"` | Vertical distribution |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Horizontal alignment |

**Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "column-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["title", "time"], "align": "center" },
      { "id": "title", "component": "Text", "text": "### Bay Point" },
      { "id": "time", "component": "Text", "text": "Arrives at 10:25" }
    ]
  }
}
```

### List (A2UI)

A scrollable list for data-bound or static collections. Automatically virtualizes above 100 items.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `direction` | `"vertical" \| "horizontal"` | `"vertical"` | Scroll direction |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Alignment across the list |

The list is capped at 20 rem high, or `--oc-a2ui-list-height`, and virtualizes above 100 items. **Accessibility:** a `list` named "List", unless `@accessibility.label` is set.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "list-example",
    "dataModel": {"stops": [{"name": "Harbour"}, {"name": "Bay Point"}, {"name": "Lighthouse"}]},
    "components": [
      { "id": "root", "component": "List", "children": {"componentId": "stop", "path": "/stops"}, "@accessibility": {"label": "Stops"} },
      { "id": "stop", "component": "Text", "text": {"@path": "name"} }
    ]
  }
}
```

### Card (A2UI)

A surface container around one child. Wrap multiple children inside a `Column` or `Row`.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `child` | Component ID | Required | Content |

**Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "card-example",
    "components": [
      { "id": "root", "component": "Card", "child": "seat" },
      { "id": "seat", "component": "Text", "text": "Coach B, seat **12A**" }
    ]
  }
}
```

### Tabs (A2UI)

Tabbed panels sharing one area while preserving tab state across data updates.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `tabs` | Array of `{ title, child }` | Required | At least one tab. `title` is a dynamic string and `child` a component ID |

**Accessibility:** arrow keys, Home and End select a tab. The tab list is named "Tabs", unless `@accessibility.label` is set.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "tabs-example",
    "components": [
      { "id": "root", "component": "Tabs", "tabs": [{"title": "Outbound", "child": "out"}, {"title": "Return", "child": "back"}] },
      { "id": "out", "component": "Text", "text": "09:00 from Central" },
      { "id": "back", "component": "Text", "text": "17:30 from Bay Point" }
    ]
  }
}
```

### Modal (A2UI)

Renders `trigger` inline and opens `content` inside a focus-trapped dialog when activated.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | Component ID | Required | Component that opens the dialog. Use a `Button` |
| `content` | Component ID | Required | Content of the dialog |

**Accessibility:** traps focus, closes with Escape and returns focus to the trigger. The dialog is named "Details", unless `@accessibility.label` is set. A `Button` used as the trigger also runs its own action.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "modal-example",
    "components": [
      { "id": "root", "component": "Modal", "trigger": "open", "content": "rules" },
      { "id": "open", "component": "Button", "child": "label", "action": {"event": {"name": "viewRules"}} },
      { "id": "label", "component": "Text", "text": "Fare rules" },
      { "id": "rules", "component": "Text", "text": "Refundable until departure." }
    ]
  }
}
```

### Divider (A2UI)

A horizontal or vertical separator between components.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `axis` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction |

**Accessibility:** a `separator`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "divider-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["out", "line", "back"] },
      { "id": "out", "component": "Text", "text": "Outbound: 09:00" },
      { "id": "line", "component": "Divider", "axis": "horizontal" },
      { "id": "back", "component": "Text", "text": "Return: 17:30" }
    ]
  }
}
```

### Button (A2UI)

Dispatches an event envelope to the agent or invokes a local/remote function call.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `child` | Component ID | Required | Label, usually a `Text` |
| `action` | `{ event }` or `{ functionCall }` | Required | What the button does |
| `variant` | `"default" \| "primary" \| "borderless"` | `"default"` | Visual weight |

An `event` has a `name`, and optionally a `userMessage` and a `context` object. Bindings in `context` are resolved before it is sent. A `functionCall` executes locally (for example `openUrl`) or routes remotely via `callAgentFunction`.

**Accessibility:** the button shows a busy state while an async action runs, and announces an error if it fails. A failed rule in `@checks` disables it. For an icon-only button, set `@accessibility.label`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "button-example",
    "dataModel": {"seat": "12A"},
    "components": [
      { "id": "root", "component": "Button", "child": "label", "variant": "primary", "action": {"event": {"name": "reserveSeat", "context": {"seat": {"@path": "/seat"}}}} },
      { "id": "label", "component": "Text", "text": "Reserve seat" }
    ]
  }
}
```

### TextField (A2UI)

A two-way bound text input supporting single-line, multi-line, numeric, and obscured variants.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | Dynamic string | Required | Visible label |
| `value` | Dynamic string | Required | Bind it to the data model |
| `placeholder` | Dynamic string | None | Example text |
| `variant` | `"shortText" \| "longText" \| "number" \| "obscured"` | `"shortText"` | `longText` has several lines and `obscured` hides the text |

All variants store a string in the data model, including `number`. **Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "text-field-example",
    "dataModel": {"email": "traveler@example.com"},
    "components": [
      { "id": "root", "component": "TextField", "label": "Email", "value": {"@path": "/email"}, "placeholder": "you@example.com", "@checks": [{"condition": {"@call": "email", "args": {"value": {"@path": "/email"}}}, "message": "Enter a valid email address"}] }
    ]
  }
}
```

### CheckBox (A2UI)

A two-way bound boolean checkbox.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | Dynamic string | Required | Text beside the box |
| `value` | Dynamic boolean | Required | Bind it to the data model |

**Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "check-box-example",
    "dataModel": {"quiet": true},
    "components": [
      { "id": "root", "component": "CheckBox", "label": "Quiet coach", "value": {"@path": "/quiet"} }
    ]
  }
}
```

### ChoicePicker (A2UI)

Single- or multi-choice selector displayed as radio buttons, checkboxes or chips with optional substring filtering.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `options` | Array of `{ label, value }` | Required | Choices. `label` is a dynamic string |
| `value` | Dynamic string list | Required | Selected values. Always an array, also for a single choice |
| `label` | Dynamic string | `"Choices"` | Name of the group |
| `variant` | `"mutuallyExclusive" \| "multipleSelection"` | `"mutuallyExclusive"` | One choice or several |
| `displayStyle` | `"checkbox" \| "chips"` | `"checkbox"` | Appearance. `checkbox` shows radio buttons for a single choice |
| `filterable` | `boolean` | `false` | Adds a search field |

A single choice uses native radio buttons, also when shown as chips. Arrow keys move the selection, and the user can change it but not clear it. **Accessibility:** the group is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "choice-example",
    "dataModel": {"class": ["standard"]},
    "components": [
      { "id": "root", "component": "ChoicePicker", "label": "Class", "value": {"@path": "/class"}, "displayStyle": "chips", "options": [{"label": "Standard", "value": "standard"}, {"label": "First", "value": "first"}] }
    ]
  }
}
```

### Slider (A2UI)

A two-way bound numeric range slider.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | Dynamic number | Required | Bind it to the data model |
| `max` | `number` | Required | Largest value |
| `min` | `number` | `0` | Smallest value |
| `steps` | `integer` | None | Number of equal steps. Without it, any value is allowed |
| `label` | Dynamic string | `"Value"` | Visible label |

**Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "slider-example",
    "dataModel": {"budget": 60},
    "components": [
      { "id": "root", "component": "Column", "children": ["budget", "shown"] },
      { "id": "budget", "component": "Slider", "label": "Budget", "min": 20, "max": 200, "steps": 18, "value": {"@path": "/budget"} },
      { "id": "shown", "component": "Text", "text": {"@call": "formatCurrency", "args": {"value": {"@path": "/budget"}, "currency": "USD", "decimals": 0}} }
    ]
  }
}
```

### DateTimeInput (A2UI)

A date picker, time picker, or combined date-and-time input bound to ISO 8601 strings. Enable at least one of `enableDate` or `enableTime`, or nothing renders.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | Dynamic string | Required | ISO 8601 value. Use an empty string when there is none |
| `enableDate` | `boolean` | `false` | Lets the user choose a date |
| `enableTime` | `boolean` | `false` | Lets the user choose a time |
| `min` | Dynamic string | None | Earliest value, such as `2027-01-01`, `09:00:00Z` or `2027-01-01T09:00:00Z` |
| `max` | Dynamic string | None | Latest value, in the same formats |
| `label` | Dynamic string | By type | `Date`, `Time` or `Date and time` |

A fixed `min` or `max` with a time component requires seconds and a UTC offset; otherwise the surface rejects the component. The field shows the parts of `value`, `min` and `max` that it can edit, [as written](#dates-and-time-zones). In a date-and-time field, a plain date starts at 00:00, and a plain `max` date includes the whole day. Editing a date and time keeps its UTC offset. **Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "date-example",
    "dataModel": {"departure": "2027-03-14T09:00"},
    "components": [
      { "id": "root", "component": "DateTimeInput", "label": "Departure", "value": {"@path": "/departure"}, "enableDate": true, "enableTime": true, "min": "2027-01-01T00:00:00Z" }
    ]
  }
}
```

## Related guides

- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
- [Chat components reference](10-chat-components.md)

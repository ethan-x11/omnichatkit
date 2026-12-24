# Layouts and theming

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Configure how OmniChatKit sits inside your application across six responsive layout modes, customize colors with OKLCH themes and accent seeds, integrate Tailwind CSS v4 tokens, and tune motion presets.

## Contents

- [Choose a layout](#choose-a-layout)
- [Theming](#theming)

## Choose a layout

Set `display` on `OmniChat`, or `mode` on [`LayoutShell`](10-chat-components.md#layoutshell).

| Mode | Behavior |
| --- | --- |
| `embedded` | Default. Fills its container |
| `floating` | Opens from a round button. Becomes a modal on narrow screens |
| `drawer`, `sheet` | Opens a modal panel over the page |
| `inline-drawer`, `inline-sheet` | Shares the row with your content from 768 px. Becomes a modal below that |

`drawer` and `inline-drawer` dock at the bottom by default. The other modes dock on the right. Change this with `dockPosition`.

> [!TIP]
> Give an `embedded` chat a parent with an explicit height (for example `height: "min(36rem, 80dvh)"` or a flex container). Otherwise the message list grows with its content instead of scrolling internally.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function FloatingChat() {
  return <OmniChat transport={transport} display="floating" title="Travel guide" />;
}
```

For the inline modes (`inline-drawer` and `inline-sheet`), pass your application content beside the chat via `host` and optionally provide a custom `trigger` element.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ItineraryWithChat() {
  return (
    <OmniChat
      transport={transport}
      display="inline-sheet"
      title="Travel guide"
      host={<article><h2>Kyoto itinerary</h2><p>Train at 09:00 from platform 6.</p></article>}
      trigger={<button type="button">Ask about this trip</button>}
    />
  );
}
```

## Theming

Choose `light` (default), `dark` or `high-contrast`. All OmniChatKit styles are scoped to `[data-omnichat-root]` inside `@layer omnichat`, so two chats on the same page can use different themes without affecting host page styles.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function GreenChat() {
  return <OmniChat transport={transport} theme={{ mode: "dark", seed: { accentHue: 155, accentChroma: 0.12 } }} />;
}
```

`seed` customizes the brand accent color at runtime using CSS relative colors. `accentHue` is an OKLCH hue in degrees and `accentChroma` controls its intensity. Pre-computed sRGB fallbacks are included automatically for browsers without OKLCH relative color support.

For finer control, override the semantic or component CSS variables. Because the library's rules live in the `omnichat` cascade layer, your unlayered rules take precedence without `!important`.

```css
[data-omnichat-root] {
  --oc-bubble-user-bg: oklch(0.93 0.04 155);
  --oc-ring: oklch(0.45 0.15 155);
}
```

| Variables | Use |
| --- | --- |
| `--oc-bg`, `--oc-surface`, `--oc-surface-raised` | Page, panel and raised backgrounds |
| `--oc-fg`, `--oc-fg-muted`, `--oc-border`, `--oc-ring` | Text, borders and the focus ring |
| `--oc-accent`, `--oc-accent-hover`, `--oc-accent-active`, `--oc-accent-subtle`, `--oc-accent-fg` | Primary actions and selection |
| `--oc-success`, `--oc-warning`, `--oc-destructive` | Status colors |
| `--oc-bubble-user-bg`, `--oc-bubble-assistant-bg` | Message backgrounds |
| `--oc-tool-surface`, `--oc-reasoning-surface`, `--oc-a2ui-card-bg`, `--oc-a2ui-card-nested-bg` | Tool, reasoning and A2UI surfaces |

Every rendered element also carries a stable `data-slot` attribute, such as `[data-slot="oc-button"]`, for targeted CSS rules. See the component reference guides for the slot name of each component.

If you use Tailwind CSS v4, import `omnichatkit/tokens.css` after Tailwind to expose these variables as Tailwind theme colors. You still need `omnichatkit/styles.css` for the compiled component styles.

Set `motionPreset` to `fluid` (default), `snappy`, `minimal` or `none`. All presets automatically honor the user's `prefers-reduced-motion` operating system preference.

## Related guides

- [Getting started](01-getting-started.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
- [UI primitives reference](12-ui-primitives.md)
- [Motion components reference](13-motion.md)

# Layouts and theming

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Configure how OmniChatKit sits inside your application across six responsive layout modes, customize colors with OKLCH themes and accent seeds, integrate Tailwind CSS v4 tokens, and tune motion presets.

## Contents

- [Choose a layout](#choose-a-layout)
- [Set up the header](#set-up-the-header)
- [Use the sidebar](#use-the-sidebar)
- [Set sizes, borders and classes](#set-sizes-borders-and-classes)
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

## Set up the header

`title`, `subtitle`, `icon` and `headerActions` fill one header in every layout.

| Layout | Header |
| --- | --- |
| `embedded` | Hidden by default. Appears when you set `subtitle`, `icon` or `headerActions`. Set `showHeader` to turn it on or off yourself |
| All panels | Always visible, because it holds the Close button. `showHeader` has no effect |

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { Button } from "omnichatkit/ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatWithHeader() {
  return (
    <div style={{ height: "min(36rem, 80dvh)" }}>
      <OmniChat
        transport={transport}
        title="Travel guide"
        subtitle="Online"
        icon={<img src="/logo.svg" alt="" />}
        headerActions={<Button variant="borderless" onClick={() => { location.assign("/help"); }}>Help</Button>}
      />
    </div>
  );
}
```

`icon` also appears on the built-in open button and the welcome screen. An `<img>` or `<svg>` scales to fit each place. If your own CSS sets its size, that size applies up to the space available. A custom `trigger` replaces the open button and its icon. Long titles and sub-headers are cut off with "…".

`OmniChat` adds these icons to the right of your `headerActions`. In a wide chat with saved sessions, New chat and Sessions are in the [sidebar](#use-the-sidebar) instead.

| Icon | Shown | What it does |
| --- | --- | --- |
| New chat | Always. Hide it with `showNewChat={false}` | Starts an empty chat. Without [saved sessions](03-sessions-and-models.md#save-sessions), the user cannot go back to the old one |
| Sessions | With saved sessions | Opens the session list as a dropdown |
| Full screen | Except where the chat already fills the window, such as a floating chat on a phone. Hide it with `showFullscreen={false}` | Fills the browser window. The same icon or Escape restores the size. The message being written and a running reply are kept |

A small embedded chat without a header has none of these icons. Its session list then has its own Sessions icon and **New chat** button. To change how the icons look, here and in the sidebar, use the `NewChatButton`, `SessionsButton` and `FullscreenButton` [slots](06-customization-and-headless.md#replace-parts-of-the-chat).

## Use the sidebar

With [saved sessions](03-sessions-and-models.md#save-sessions), a chat that is at least 768 px wide shows the session list as a sidebar. This applies to `embedded`, `drawer` and `inline-drawer`, and to every layout in full screen. Floating chats, side panels and phones are narrower, so they keep the header icons.

| Sidebar | What it shows | Header above the chat |
| --- | --- | --- |
| Open, the default | Your `icon`, `title` and `subtitle`, a search icon, **New chat** and the saved chats | `headerActions`, Full screen and Close. Hidden when it would be empty |
| Closed | A strip with your `icon` and buttons to open the sidebar, start a chat and search | Also `title` and `subtitle` |

An embedded chat without a header has the same sidebar, titled "Sessions". To open the list in a panel instead, set `sessionVariant="drawer"` or `"sheet"`. `sessionVariant="none"` hides the list. Both keep New chat in the header at any width.

## Set sizes, borders and classes

`OmniChat`, `ChatManager`, `SessionManager`, `A2UICanvas` and `OmniChatProvider` accept `className` and `style` for their outer element. `classNames` adds classes to the parts inside.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function StyledChat() {
  return <OmniChat transport={transport} className="travel-chat" style={{ height: "36rem", "--oc-bg": "#fffaf3" }} />;
}

export function StyledFloatingChat() {
  return <OmniChat transport={transport} display="floating" classNames={{ panel: "travel-window" }} />;
}
```

```css
.travel-chat { flex: 1; border: 1px solid #d6c7b0; border-radius: 1rem; overflow: hidden; }
.travel-window { width: 30rem; border: 1px solid #d6c7b0; border-radius: 1.5rem; }
```

| Component | `className` and `style` apply to |
| --- | --- |
| `OmniChat` | The outermost element, so `flex`, margins and [theme variables](#theming) work. `ref` points to the element inside it |
| `OmniChatProvider` | The element around your parts. Use it as the flex or grid container of your layout |
| `ChatManager` | The messages together with the message field. With `fill`, your own size takes precedence |
| `SessionManager` | The column beside the chat, or the place you gave it. For the dropdown and the drawer, use `classNames.sessionPanel` |
| `A2UICanvas` | The outer element of the surface, or the dialog in `modal` mode |

`classNames.panel` styles the window of a floating chat, drawer or sheet while it is open:

- The window is never larger than the browser window. In full screen, and as a floating chat on a phone, it ignores your size, margins and rounded corners.
- Set its color with `--oc-bg`. A `background` stays hidden behind the content.
- A border on `className` surrounds the chat's place in your page instead, which can look empty in these modes.

A closed `SessionManager` ignores your width and height, so it leaves no empty column. If you use Tailwind CSS, `className` wins over a conflicting class for the same element in `classNames`.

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

For finer control, override the semantic or component CSS variables. Because the library's rules live in the `omnichat` cascade layer, your unlayered rules take precedence without `!important`. The only exceptions are the size of a window that fills the browser and of a closed session list, so that [your own sizes](#set-sizes-borders-and-classes) cannot break them.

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
| `--oc-tool-surface`, `--oc-reasoning-surface` | Backgrounds of opened tool calls and reasoning |
| `--oc-a2ui-card-bg`, `--oc-a2ui-border`, `--oc-a2ui-card-radius` and others | A2UI surfaces. See [all A2UI variables](14-a2ui-basic-catalog.md#style-basic-components) |

Every rendered element also carries a stable `data-slot` attribute, such as `[data-slot="oc-button"]`, for targeted CSS rules. See the component reference guides for the slot name of each component.

If you use Tailwind CSS v4, import `omnichatkit/tokens.css` after Tailwind to expose these variables as Tailwind theme colors. You still need `omnichatkit/styles.css` for the compiled component styles.

Declare the layer order before you import Tailwind. It lets this library override Tailwind's reset, and lets your utility classes override this library:

```css
@layer theme, base, omnichat, components, utilities;
@import "tailwindcss";
@import "omnichatkit/tokens.css";
@import "omnichatkit/styles.css";
```

Without the first line, import order decides. If Tailwind loads first, utilities passed through `className`, `classNames` or `a2uiClassNames` have no effect where the library sets the same property. If it loads last, its reset removes this library's spacing and heading sizes.

Set `motionPreset` to `fluid` (default), `snappy`, `minimal` or `none`. All presets automatically honor the user's `prefers-reduced-motion` operating system preference.

## Related guides

- [Getting started](01-getting-started.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
- [UI primitives reference](12-ui-primitives.md)
- [Motion components reference](13-motion.md)

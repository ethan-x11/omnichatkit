---
"omnichatkit": minor
---

Redesigned the A2UI Basic Catalog, and made every part of it open to restyling.

- All 18 components have a new look with raised cards, a clear type scale and matching controls. A card is now as wide as its content, with a minimum of `20rem`, instead of always filling the message. Set `--oc-a2ui-min-width: 100%` for full-width cards.
- `a2uiClassNames` on `OmniChat`, `A2UICanvas` and the `OmniChatProvider` config adds classes to components and their parts. Agents still cannot send classes or styles.
- New `--oc-a2ui-*` variables control card shape, borders, spacing, control size, icon size and widths. `--oc-a2ui-card-bg` and `--oc-a2ui-card-nested-bg` now take effect, and their defaults are swapped.
- Visual styles moved from inline attributes to the stylesheet, so your CSS overrides them without `!important`. Each component also has a `data-a2ui` attribute with its name.
- A `ChoicePicker` for a single choice uses radio buttons. Users can change their selection but can no longer clear it by selecting it again. Tests that look for checkboxes or pressed chips need an update.
- `AudioPlayer` shows its `description` above the player.
- Headings, dividers and spaced rows keep their size under Tailwind's reset and in centered columns.

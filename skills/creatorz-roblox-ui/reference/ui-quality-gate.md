# UI quality gate

Use this checklist before calling any Roblox interface done. It is the review the user would do,
written down. Every line is a pass/fail you can see on a `studio_screenshot` or measure in code.

## 1. Layout and safe areas

- [ ] Designed at 1280×720 and scaled with `UI.Screen` (UIScale), never positioned as a percentage of
      the viewport by hand.
- [ ] Nothing interactive in the top 60 px (Roblox top bar) or the bottom 24 px (mobile home bar).
- [ ] Thumb zones: the bottom-left and bottom-right 160×160 areas hold only secondary actions.
- [ ] Every touch target is at least 44×44 px at 1× (56 px for the primary action).
- [ ] Windows are centred, at most 86% of the screen width and 90% of the height; content scrolls
      inside, the frame does not.
- [ ] 24 px of breathing room around a window, 18-20 px padding inside, 12 px between cards.
- [ ] Text wraps instead of clipping; no label is cut by a fixed width.
- [ ] On a 375 px-wide phone (about 0.29 scale), the smallest text is still readable and no button
      overlaps another.

## 2. Type

- [ ] Two sizes per screen, three at most: title 22-30, body 14-16, caption 11-12.
- [ ] Two weights: one regular/medium for body, one bold for numbers and titles.
- [ ] Line height 1.35-1.5 for body copy; numbers use tabular alignment (right-aligned in columns).
- [ ] Labels are tracked (0.5-1.5 px at 11-12 px) and optionally uppercase; body copy is not.
- [ ] Contrast: body text at least 4.5:1 against its surface, large text at least 3:1, never pure
      #FFFFFF on a mid-grey surface.
- [ ] No more than one font family + one display face; Roblox built-ins are mapped deliberately
      (Gotham family for UI, a display face for the game title only).
- [ ] Fallback sizes at phone width never drop below 10 px effective.

## 3. Colour and depth

- [ ] One accent colour, one currency colour, one success, one danger. Nothing else is saturated.
- [ ] Ground, surface and surface-2 are three close steps, not three unrelated colours.
- [ ] A surface has either a 1 px hairline stroke or a soft shadow, rarely both heavy.
- [ ] Disabled is 40-50% opacity and loses its accent; selected uses the accent fill or a 2 px
      accent stroke, not both plus a glow.
- [ ] Gradients run in one direction family (usually 135-160°) and only on the focal surface.
- [ ] Icon tint follows the text colour of its context; currency icons keep their currency colour.

## 4. States and motion

- [ ] Default, hover, pressed, disabled and selected exist for every interactive component.
- [ ] Hover: surface +6-8% lightness or a 2-4% lift, 120 ms.
- [ ] Pressed: 95% scale, 80 ms, springs back.
- [ ] Windows: open from 92% scale with a Back ease in 0.35-0.45 s; close in 0.2 s.
- [ ] Toasts: slide in 0.25 s, stay 3 s, slide out 0.2 s; at most three on screen.
- [ ] Numbers count up over 0.3-0.5 s; money never animates down without a reason.
- [ ] Nothing loops on idle UI (no pulsing, spinning or bouncing), except a deliberate loading state.
- [ ] Gamepad: focus ring visible, D-pad order follows the visual order.

## 5. Icons and imagery

- [ ] One family (Lucide), one stroke weight, sized 16 inline, 20 in buttons, 24-32 in headers,
      48-64 in cards.
- [ ] No emoji, no random images, no icon with a tint that fights its background.
- [ ] Icon-only buttons have a hover tooltip or a text label beside them.
- [ ] Images sit inside the surface radius, never bleed past it; a thumbnail has a fallback.

## 6. Content and behaviour

- [ ] The UI asks the server; the server decides money, items, rewards and cooldowns.
- [ ] Every remote has a pending state: the button shows a spinner and cannot be pressed twice.
- [ ] Errors are human ("Not enough coins", "This item is sold out"), not error codes.
- [ ] Empty states say what to do next; loading states show a skeleton or a spinner, never a blank box.
- [ ] Numbers are formatted (1,240 / 12.4K) and consistent between HUD and shop.
- [ ] Closing a window with Escape, the close button and a click outside all work.

## 7. Review procedure

1. `studio_screenshot` in edit mode: composition, spacing, hierarchy.
2. `studio_playtest` at 1280×720: interaction, states, numbers.
3. Change the Studio test device to a phone (or scale the window to 375 px): clipping, thumb reach,
   text size.
4. Compare with the Designz artboard or the reference image at the same crop; list the differences
   and fix alignment, padding, contrast, hierarchy — in that order.
5. Only then report it done, with what you checked and what you could not.

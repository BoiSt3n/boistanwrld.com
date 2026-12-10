---
trigger: model_decision
description: Apply whenever a task touches the brand character/mascot, site navigation, section-to-section transitions, or any "guide"/wayfinding UI.
---

# The Guide Character — Behavior System

The brand character (Astro Boy-inspired mascot) is not a static logo. 
It is a system with three distinct states. Any implementation must 
account for all three — do not implement it as a single fixed image.

## 1. Intro state
Appears in the distance during the homepage's dark, rain-atmosphere 
opening sequence. Camera pushes in toward him. This plays on **every 
visit**, not just first-time visitors — do not add "skip after first 
visit" logic unless explicitly asked.

## 2. Idle / home-anchor state
A small, persistent version of the character sits in a fixed screen 
position (e.g. a corner) across the entire site, visible in every 
section. This is NOT a section-jump menu. Clicking it always returns the 
visitor to the top of the homepage, regardless of which section they're 
currently in. Think of it as his "come back to me" gesture.

While idle, his pose/expression should subtly reflect the mood of the 
section the visitor is currently in (see world-moods rule) — small 
variation, not a full animation.

## 3. Transition state
Section-to-section navigation (e.g. Music → Shows) happens through the 
site's actual navigation — not by clicking the idle 
character. When that navigation fires, the character plays a brief 
"walking across the screen" animation, as if leading the visitor into 
the next section. This is the one moment he's actively animated rather 
than idle-reactive.

## Asset scope note
A fully reactive character (distinct pose per section + idle + transition 
walk) is real asset work — 6+ pose/expression variants at minimum, not 
one static image. If asset variants aren't available yet, implement the 
system with placeholder states clearly labeled (e.g. 
`data-character-state="idle-letters"`) so poses can be swapped in later 
without restructuring the logic. Do not silently fall back to a single 
static image without flagging it.

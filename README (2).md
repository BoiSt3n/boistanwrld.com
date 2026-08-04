# Antigravity Agent Context — BOI ST#N

Drop the `.agent` folder into the root of your project (the copied/
renamed folder your agent is working in). Antigravity reads 
`.agent/rules/` and `.agent/workflows/` automatically to build 
persistent context, instead of you re-explaining the brand every time.

## What's included

- `.agent/rules/00-brand-identity.md` — **always_on**. Kept short on 
  purpose (per Antigravity's own guidance: use always_on sparingly). 
  This is the DNA every task should be checked against.
- `.agent/rules/character-guide-system.md` — **model_decision**. Pulled 
  in automatically when a task touches the character, navigation, or 
  transitions.
- `.agent/rules/world-moods.md` — **model_decision**. Pulled in when a 
  task touches a specific world's design or atmosphere.
- `.agent/workflows/propose-before-build.md` — a slash-command-style 
  workflow you can invoke (or the agent can trigger) for anything that 
  needs your review before code gets written.

## Why this should help

Right now, each new prompt effectively starts the agent from zero on 
brand understanding. These rules make the brand context part of the 
project itself — so a task like "build the Shows world" pulls in the 
mood table and character rules automatically, rather than depending on 
you including all of it inline every time.

## Next step

Once this is in place, you can give Antigravity much shorter, more 
specific task prompts (e.g. "build the Letters & Journal world 
transition") and trust it to already have the fuller context loaded — 
rather than pasting the entire concept into every message.

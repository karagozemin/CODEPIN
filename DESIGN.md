# Design

For anyone changing the web app in `app/`. Tokens and components live in `app/src/ui/style.css`; the 3D scene in `app/src/scene/scene.ts`.

## Product surfaces

The home and V1 play screens use the hash block described below. The [app review](app/src/screens/Review.tsx) pairs recorded Testnet receipts with independent local host examples. Label the source of each outcome. A replay confirmation never signs. The [live V2 trial](app/src/screens/LiveSwap.tsx) names the selected versions, holders and net limits before passkey approval. Keep the quote separate from the signed minimum and require explicit review of a replacement.

The static [V1 walkthrough](sdk/playground/recorded.html) and [V2 receipts](docs/pages-v2/review.html) must remain readable without JavaScript. The interactive V2 limits calculator only changes local numbers. Use the same logo and typography across both versions. Keep full hashes available alongside abbreviated labels.

The [fleet replay](app/src/screens/Fleet.tsx) holds addresses and the signed limits in place. Numbered buttons change recorded steps only. Keep pool 1 highlighted, label the direct control separately and show the code version in text. Preserve keyboard focus, the script-free [Pages version](sdk/playground/fleet-page.ts) and the distinction between live reads and receipts. An unavailable network must leave every replay step usable.

## The idea

A contract's code hash has 64 hex digits. The app draws them as 64 columns in an 8 × 8 block, each as tall as its digit. An approval is a **key**: the mould of one hash. On the same code every pin lands at once and the key sits flush. On other code it stops on the first column that is too tall.

The scene doesn't decide the outcome by animation. The key falls until a pin meets a column, computed from the two hashes. On the app's real steps the block moves only after the network has answered.

Three colours carry meaning, everywhere:

| Colour | Means |
|---|---|
| Yellow | Yours: the code you pinned, and the next thing to do |
| Ink | The code a contract runs, when nothing is wrong |
| Red | Code that changed, or an action that harms you |

Never use yellow for a warning about someone else's action, or red as decoration.

## Logo

`codepin.png` at the repo root is the original. The app and the evidence page use it only scaled down (`app/public/logo.png`, `app/public/logo-512.png`, `sdk/playground/logo.png`), on its own light background with rounded corners. Don't redraw, recolour or crop it. In the app, CSS brightens it by 1.6% so that its background meets the page colour. Next to the name it is 44 px in the app and 56 px on the evidence page.

## Colour

| Token | Value | Use |
|---|---|---|
| `--bg` | `#e9ecee` | Page |
| `--panel` | `#ffffff` | Cards, rows, plain buttons |
| `--ink` | `#14171a` | Text |
| `--mut` | `#565e65` | Secondary text |
| `--line` | `#cdd3d7` | Borders, dividers |
| `--gold` / `--gold-deep` | `#ffc31a` / `#c98f00` | Main button and its side, pinned code |
| `--red` / `--red-soft` | `#cf2a14` / `#fbe3de` | Changed code, harmful action |

No gradients, glass, glows or emoji.

## Type

Host Grotesk for text, Commit Mono for hashes, addresses and argument names. Both are self-hosted.

| Role | Size | Weight |
|---|---|---|
| Entry headline | 46–96 px, line height 0.98, tracking −0.042em | 720 |
| Step title | 40–74 px | 700 |
| Page title | 36–58 px | 720 |
| Card title | 28 px | bold |
| Lead text | 18–22 px | 400 |
| Body | 17 px, line height 1.5 | 400 |
| Hash digits | 14 px mono, two columns of 8 digits | 400 |

## Layout

- **Entry page and walkthrough:** text on the left, the block on the right; below 900 px the block is above the text. The same 3D scene stays mounted between the two.
- **Walkthrough:** one thing to do per screen, with one main button.
- **Wallet:** a 1040 px column. Technical detail goes behind "Details", closed by default.
- Corner radius: 10–13 px for buttons, 14–20 px for cards. Card padding 22–36 px.

## Components

- **Button** (`.btn`): has a 4–6 px solid side and goes down when pressed. `gold` is the main action, one per screen. `red` harms you (replace the code, send to changed code, revoke). `ink` is neutral but important. `text` is for ways out.
- **Badge**: a short status in words. Yellow when something waits for you, red for changed code, ink for completed actions, grey for the rest.
- **Print** (`Print.tsx`): the block seen from above, for lists. Square size is the digit's value.
- **Code card** (`Code` in `parts.tsx`): the print, a title and all 64 digits with a copy button. Two of them side by side are the comparison. When they differ, the pair shakes once.
- **Rows** (`.item`): prints, what it is, how it was signed, status. The whole row is the link.
- **Transactions** (`Receipts.tsx`): each real transaction slides in from the edge as a slip saying what it did, then drops into the pile beside the balance. The pile opens as a list, grouped by part of the story, and every row links to the explorer. At the end a "Done" stamp lands, and the list starts with the conclusion. A slip never covers the main button.
- **Empty state**: a flat block with no columns, one sentence, one button.
- **Loading**: grey bars for pages; for actions, three hopping blocks next to the button with what is happening ("Deploying a test router").
- **Error**: a white card with what failed in red and what to do in ink, under the button that failed. The button stays usable.

## Motion

- Columns move in a wave from the nearest corner when code changes. During setup, each finished step raises one row.
- Press, fit, jam, a new transaction and the end have a short sound. It can be turned off, and nothing plays before the first click.
- With "reduce motion" on, everything jumps to its end state.

## Words

Say **pin** for approving a code version, **pinned** and **normal** for the two kinds of signature, and **approval** for a call waiting to be signed or sent. State the result and the cause ("100 TUSD left your wallet and nothing came back"). Say what CODEPIN doesn't cover on the entry page and at the end of the walkthrough.

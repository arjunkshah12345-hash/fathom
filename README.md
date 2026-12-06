# Fathom

An open-source, self-hostable daily obscurity quiz with an underwater theme. Seven prompts, 25 seconds each: name any valid answer, and the less obvious it is, the deeper you sink. No accounts, no analytics, no API keys, and no npm dependencies.

**Play it now:** https://arjunkshah12345-hash.github.io/fathom/ (static build on GitHub Pages; Depth Charge multiplayer needs a self-hosted server).

## Run locally

Use Node.js 22.12 or newer. Run `npm start` and open `http://127.0.0.1:4173`. `npm test` runs the native Node tests.

Wrong guesses bounce back, so players can keep trying until the 25-second clock runs out. When the clock hits zero, whatever is in the box is submitted automatically.

To play with friends on the same network, run `HOST=0.0.0.0 npm start` and have everyone open `http://<your-LAN-IP>:4173/party.html`. One player creates the room and shares the five-character code. For internet hosting, put a single Node process behind an HTTPS reverse proxy, or run `docker build -t fathom .` and `docker run --rm -p 4173:4173 -v fathom-data:/app/data fathom`.

## How guesses are judged

1. **Local matcher first.** Every prompt has a curated answer list in `puzzle-data.js`. A small trained model (`judge-model.js`, weights in `training/weights.json`) matches the guess against that list. It accepts typos, aliases and names without middle initials ("John Kennedy"), but it refuses when two answers are equally close. The same code runs in the browser and on the server, so static hosting still works with the curated lists.
2. **Wikidata for open prompts.** Broad prompts (US presidents, programming languages, African countries, Nobel physicists) accept answers that aren't on the list. The server looks the guess up on Wikidata and checks membership with a single SPARQL query, and it accepts only when exactly one matching entity fits. Results are cached in memory. A 429 response pauses lookups until the `Retry-After` time passes. While Wikidata can't be reached, players see a message saying that only guidebook answers count.
3. **Real players set rarity.** Every accepted answer is counted once per run. After a prompt reaches `FATHOM_MIN_SAMPLES` plays, its tiers come from what players actually typed: 20% or more of players is Shallows, under 1% is Abyssal.

| Variable | Default | Purpose |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `4173` | Listen address |
| `FATHOM_CONTACT` | unset | Contact URL or email added to the Wikidata User-Agent. Set this on public servers, since Wikimedia throttles anonymous clients. |
| `FATHOM_OFFLINE` | unset | Set to `1` to skip Wikidata and use the curated lists only |
| `FATHOM_WIKIDATA_TIMEOUT` | `2800` | Per-request timeout in ms |
| `FATHOM_WIKIDATA_SEARCH_LIMIT` | `6` | Search hits considered per guess |
| `FATHOM_MIN_SAMPLES` | `25` | Plays before real popularity replaces editorial rarity |
| `FATHOM_JUDGE_RATE` | `40` | Judge requests per minute per IP |
| `FATHOM_DATA_DIR` | `./data` | Where popularity counts are stored |

Wikidata search ranks by label. When a common word shadows the intended entity (for example "Elm", the programming language), that answer can be missed. If it matters, add it to the curated list.

## Retraining the matcher

The trainer needs no packages and no network. It runs on a laptop CPU in well under a minute:

```sh
python3 training/train.py                 # bundled puzzles + training/catalog.json
python3 training/train.py --bundled-only  # bundled puzzles only
```

It splits entities into training and held-out sets, fits the weights, writes them to `training/weights.json`, and prints held-out accuracy by error type. Typos, aliases, near-miss real words and removed members are each scored separately. `training/build_dataset.py` rebuilds the periodic-table catalog from `training/sources/elements.tsv`. `training/binder_train.py` runs the same training on a free, temporary mybinder.org CPU. It needs `requests` and `websocket-client`.

## How the game works

- The daily deck is seeded by UTC date, so everyone running the same corpus gets the same seven prompts. Archive, unlimited and themed modes reuse the local corpus. Solo history is stored in the browser, not on a server.
- Depth Charge supports 2–8 players. A correct answer passes the charge on, but the fuse keeps running. If it blows while you hold it, you lose a life. Room state lives on the server and disappears on restart or after an hour of inactivity.
- To contribute content, add a uniquely named puzzle to `puzzle-data.js`, source-check its accepted answers, then run `npm test`. Keep one special deepest answer per prompt. For an open prompt, use `openPuzzle` with a Wikidata membership spec (`instanceOf`, `positionHeld`, `claim`, or `and`).
- `art.js` draws the scene locally. VT323 is bundled under the SIL Open Font License; see `assets/FONT-LICENSE.txt`. The rest of the project is MIT-licensed.

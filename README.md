# Granite & Aurora — Championship Curling 🥌

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/fahrimoh004-stack/best-curling-game-01/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/fahrimoh004-stack/best-curling-game-01/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

You skip **Aurora** (teal) against the **Ember** rink (coral) in a championship
final under the arena lights. A complete top-down curling game in the browser:
pebbled ice, a big concentric house, guards, draws, freezes and thunderous
takeouts — with sweeping that really matters.

## The game

- **Full match structure** — 8 stones per team per end, 4/6/8-end matches,
  hammer that passes to the team that didn't score (and stays on a blank end),
  per-end scoreboard, live "counting" indicator, end summaries and a trophy
  screen with rematch.
- **Real curling physics** — friction, late-breaking curl, stone-on-stone
  momentum (hit-and-stick, rolls, double takeouts), hog-line and back-line
  removal, and the free-guard-zone rule for the first four stones.
- **Sweeping** — hold **S** / the mouse (or wiggle it) while your stone runs:
  your two sweepers polish a visible brush trail into the ice, carrying the
  stone farther and holding it straighter.
- **A skip who thinks** — the Ember AI reads the house and calls draws around
  guards, centre guards to protect shot rock, freezes, peels and takeouts,
  searching deliveries with the same physics you get. Three difficulties:
  Club, Pro, Championship.
- **Aim ghost-path** — the dotted line previews exactly where your weight and
  curl will take the stone, with an impact marker on takeouts.
- **Synthesised sound** — granite rumble, broom swishes, takeout clacks and
  arena swells, all generated with WebAudio. No audio files, no network,
  no libraries: static files only.

## Controls

| Input | Action |
|---|---|
| Mouse move / ← → | Aim |
| Q / E | Curl counter-clockwise ↺ / clockwise ↻ |
| Hold SPACE or mouse, release | Charge weight, deliver |
| S / hold mouse / wiggle | Sweep while the stone runs |
| P | Pause |
| M | Mute |
| H | Help |
| R | Restart match |
| Enter | Start / next end |

Weight guide on the meter: guard ≈ 38% · draw ≈ 52% · tee ≈ 58% · takeout ≈ 74%+.

## Run it

Static files — open `game/index.html` in desktop Chrome, or serve locally:

```sh
node serve.ts          # http://localhost:8077/
# or
python3 -m http.server -d game 8077
```

Deterministic screenshot staging: `?shot=cover|play|sweep|result&seed=20261229`
(see `shots.json`).

## Layout

- `game/index.html` + `game/src/` — the game (`main`, `state`, `physics`,
  `ai`, `render`, `audio` modules, plain ES modules, zero dependencies)
- `screenshots/` — real renders of the game itself
- `main.ts` — hand-in program (Node 22, standard library only)
- `serve.ts` — tiny local static server

MIT licensed. Built for [make.fun](https://make.fun) — *Make the best curling game*.

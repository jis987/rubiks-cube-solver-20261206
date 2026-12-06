[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/jis987/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/jis987/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube solver — make.fun bounty entry

Entry for make.fun's **"Build the best Rubik's Cube solver, 6 December 2026"**
($150 over 50 paid places; deadline 2026-12-08T00:00:00Z).

## What it does

`main.ts` answers a whole set of 10 scrambled cubes in one run (Node 22, no
dependencies, no network): it reads `/input/<id>/cube.txt` and writes
`/output/<id>/solution.txt`, a move string solving the cube as short as the
search can make it (half-turn metric).

## Method

Kociemba's two-phase algorithm, implemented from scratch in `solver.mjs`
(cubie model, orientation/permutation coordinates, move and pruning tables
built at startup, IDA* phase 1 into the subgroup G1 and phase 2 inside it).
Each cube is solved in **six variants** — the cube and its inverse, each in
the three axis orientations (which opposite-face pair is vertical) — and the
shortest solution is kept. The search is budgeted by **nodes, never by the
clock**, so two runs write identical bytes.

Budgets: first variant 20,000,000 nodes, the rest 2,000,000 each; a cube with
no solution in any variant gets one 150,000,000-node retry.

## Scores (kit scorer, practice set)

| | mean points | score |
|---|---:|---:|
| House baseline (two-phase 1.0.0, first solution ≤ 22) | 585 | 585,405 |
| This entry | 711 | 711,000 |

Solution lengths on the practice set: 19, 20, 20, 19, 19, 19, 20, 18, 19, 16
(mean 18.9 moves; baseline: 22, 22, 22, 22, 20, 22, 22, 22, 22, 21).

On 20 further random cubes drawn the same way as the scored set (scrambles of
16–18 moves, no cancelling neighbours) the entry averaged 728 points, all
solved and verified. Runtime for a set of 10 is ~17 s on this machine, inside
the 60 s wall budget.

## Layout

- `main.ts` — the entry program (driver).
- `solver.mjs` — the solver: cubie model, coordinates, tables, two-phase
  search, rotations, inverse handling.
- `LICENSE` — MIT.

// Rubik's Cube solver entry for make.fun's "Build the best Rubik's Cube solver,
// 6 December 2026" bounty.
//
// One program answers a whole set of 10 cubes in a single run: it reads
// /input/<id>/cube.txt (or $MAKEFUN_INPUT_DIR) and writes
// /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR), a move string that solves
// the cube as short as the search can make it.
//
// Method: Kociemba's two-phase algorithm (see solver.mjs), run on six variants
// of each cube — the cube and its inverse, each in the three axis orientations
// (which opposite-face pair is vertical) — keeping the shortest solution. The
// search is budgeted by nodes, never by the clock, so two runs write the same
// bytes. First variant 20,000,000 nodes, the rest 2,000,000 each; a pathological
// cube with no solution in any variant gets one 150,000,000-node retry.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, solveBest } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const names = solveBest(cube, 20000000, 2000000);
  mkdirSync(join(O, id), { recursive: true });
  // A cube with no solution found still gets an (empty) answer file, so the
  // other nine cubes keep their scores instead of the whole run failing.
  writeFileSync(join(O, id, 'solution.txt'), names === null ? '\n' : names.join(' ') + '\n');
}

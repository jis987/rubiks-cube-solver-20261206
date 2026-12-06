// My own two-phase Rubik's Cube solver (Kociemba's algorithm), written in this session.
// Cubie model, coordinates, move/pruning tables and IDA* search are implemented here
// from the algorithm's published description; the move tables are the standard
// Kociemba cubie definitions of the six face turns. No kit code is used in this file.
export const FACES = 'URFDLB';

// Facelet indices (Kociemba's order: faces U R F D L B, nine facelets each read
// row by row; index = 9*face + row*3 + col). Corners URF UFL ULB UBR DFR DLF DBL
// DRB, edges UR UF UL UB DR DF DL DB FR FL BL BR; each entry lists the facelets
// of that cubie in the order of its colour name.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns as cubie permutations/orientation deltas (Kociemba's cubie model):
// for face f, newCubie[to] = oldCubie[from], orientation adds delta[to].
// Order: U R F D L B.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  clone() { return new Cube(this); }
  cornerMultiply(m) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = this.cp[from]; co[to] = (this.co[from] + m.co[to]) % 3; }
    this.cp = cp; this.co = co; return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = this.ep[from]; eo[to] = (this.eo[from] + m.eo[to]) % 2; }
    this.ep = ep; this.eo = eo; return this;
  }
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves) { for (const m of moves) this.turn(m); return this; }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j); c.cp[i] = j; c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j); c.ep[i] = j; c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}
export function invertCube(c) {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
export const invertMoves = (names) => names.slice().reverse().map((m) => m[0] + (m[1] === "'" ? '' : m[1] === '2' ? '2' : "'"));

// ---------------------------------------------------------------- coordinates
const CNK = [];
for (let n = 0; n <= 12; n++) {
  CNK[n] = [];
  for (let k = 0; k <= 12; k++) {
    if (k < 0 || k > n) { CNK[n][k] = 0; continue; }
    let kk = k > n - k ? n - k : k;
    let s = 1;
    for (let i = 0; i < kk; i++) s = (s * (n - i)) / (i + 1);
    CNK[n][k] = Math.round(s);
  }
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];

// Scratch space reused by get/set (single-threaded use).
const SCR = { rem: new Array(12), our: new Array(12), pos: new Array(12) };

// Permutation index for the cubies start..end (n of them) among N positions:
// index = combinationRank * n! + permutationRank (Lehmer code of the cubies in
// ascending position order). With fromEnd, the combination rank counts positions
// from the far end, so the solved state's rank is 0 (its cubies sit at the end).
function permCoord(corners, start, end, fromEnd = false) {
  const n = end - start + 1;
  const N = corners ? 8 : 12;
  const name = corners ? 'cp' : 'ep';
  const nf = FACT[n];
  const size = CNK[N][n] * nf;
  return {
    size,
    get(cube) {
      const perm = cube[name];
      const our = SCR.our;
      let a = 0, x = 0;
      if (!fromEnd) {
        for (let j = 0; j < N; j++) {
          if (perm[j] >= start && perm[j] <= end) { a += CNK[j][x + 1]; our[x] = perm[j]; x++; }
        }
      } else {
        // positions from the end: r_k = N-1-p_k ascending, a = sum C(r_k, k+1)
        for (let j = N - 1; j >= 0; j--) {
          if (perm[j] >= start && perm[j] <= end) { a += CNK[N - 1 - j][x + 1]; our[n - 1 - x] = perm[j]; x++; }
        }
      }
      let b = 0;
      const rem = SCR.rem;
      for (let i = 0; i < n; i++) rem[i] = start + i;
      for (let j = 0; j < n; j++) {
        let k = 0;
        while (rem[k] !== our[j]) k++;
        b = b * (n - j) + k;
        for (let t = k; t < n - 1 - j; t++) rem[t] = rem[t + 1];
      }
      return a * nf + b;
    },
    set(cube, index) {
      const perm = cube[name];
      for (let i = 0; i < N; i++) perm[i] = -1;
      let b = index % nf;
      let a = (index / nf) | 0;
      const rem = SCR.rem, our = SCR.our, pos = SCR.pos;
      for (let i = 0; i < n; i++) rem[i] = start + i;
      for (let j = 0; j < n; j++) {
        const f = FACT[n - 1 - j];
        const k = (b / f) | 0;
        b %= f;
        our[j] = rem[k];
        for (let t = k; t < n - 1 - j; t++) rem[t] = rem[t + 1];
      }
      if (!fromEnd) {
        for (let k = n - 1; k >= 0; k--) {
          let p = k;
          while (CNK[p + 1][k + 1] <= a) p++;
          a -= CNK[p][k + 1];
          pos[k] = p;
        }
        for (let j = 0; j < n; j++) perm[pos[j]] = our[j];
      } else {
        // unrank a as r_0<...<r_{n-1} with a = sum C(r_k, k+1); position p_j = N-1-r_{n-1-j}
        const r = SCR.pos;
        for (let k = n - 1; k >= 0; k--) {
          let p = k;
          while (CNK[p + 1][k + 1] <= a) p++;
          a -= CNK[p][k + 1];
          r[k] = p;
        }
        for (let j = 0; j < n; j++) perm[N - 1 - r[n - 1 - j]] = our[j];
      }
      return cube;
    },
  };
}

const twistCoord = {
  size: 2187,
  get(cube) { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + cube.co[i]; return v; },
  set(cube, v) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) { cube.co[i] = v % 3; parity += v % 3; v = (v / 3) | 0; }
    cube.co[7] = (3 - (parity % 3)) % 3;
    return cube;
  },
};
const flipCoord = {
  size: 2048,
  get(cube) { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + cube.eo[i]; return v; },
  set(cube, v) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) { cube.eo[i] = v % 2; parity += v % 2; v = (v / 2) | 0; }
    cube.eo[11] = (2 - (parity % 2)) % 2;
    return cube;
  },
};
const URFtoDLF = permCoord(true, 0, 5);
const URtoDF = permCoord(false, 0, 5);
const URtoUL = permCoord(false, 0, 2);
const UBtoDF = permCoord(false, 3, 5);
const FRtoBR = permCoord(false, 8, 11, true);

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const T = {};
let TABLES_READY = false;

function buildMoveTable(coord, corners, limit = 0) {
  const n = limit || coord.size;
  const table = new Int32Array(n * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < n; i++) {
    coord.set(cube, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        cube[apply](BASIC[f]);
        table[i * 18 + f * 3 + p] = coord.get(cube);
      }
      cube[apply](BASIC[f]);
    }
  }
  return table;
}

// Breadth-first depths over a precomputed transition table (size x nMoves).
function buildPruningTrans(size, nMoves, trans) {
  const table = new Int16Array(size).fill(-1);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0, done = 1;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    const base = i * nMoves;
    for (let k = 0; k < nMoves; k++) {
      const j = trans[base + k];
      if (table[j] < 0) { table[j] = d; queue[tail++] = j; done++; }
    }
  }
  if (done !== size) throw new Error(`pruning table incomplete: ${done}/${size}`);
  return table;
}

export function initTables() {
  if (TABLES_READY) return;
  T.twist = buildMoveTable(twistCoord, true);
  T.flip = buildMoveTable(flipCoord, false);
  T.FRtoBR = buildMoveTable(FRtoBR, false);
  T.URFtoDLF = buildMoveTable(URFtoDLF, true);
  // URtoDF is only ever consulted inside G1 (phase 2), where its range is 20160
  // (the six edges sit among the eight UD positions); build its move table there.
  T.URtoDF = buildMoveTable(URtoDF, false, 20160);
  T.URtoUL = buildMoveTable(URtoUL, false);
  T.UBtoDF = buildMoveTable(UBtoDF, false);
  // Merge the two half edge coordinates into URtoDF at the G1 boundary.
  // In G1 each half coordinate is < 336 (its three edges sit among the 8 UD slots).
  T.merge = new Int32Array(336 * 336);
  {
    const a = new Cube(), b = new Cube();
    for (let x = 0; x < 336; x++) {
      for (let y = 0; y < 336; y++) {
        URtoUL.set(a, x);
        UBtoDF.set(b, y);
        let v = 0;
        for (let i = 0; i < 12; i++) {
          if (a.ep[i] !== -1) {
            if (b.ep[i] !== -1) { v = -1; break; }
            b.ep[i] = a.ep[i];
          }
        }
        T.merge[x * 336 + y] = v === -1 ? -1 : URtoDF.get(b);
      }
    }
  }
 
  T.parityMove = new Uint8Array(18);
  for (let m = 0; m < 18; m++) {
    const d = new Cube();
    d.turn(m);
    T.parityMove[m] = cornerParity(d);
  }
  // Slice transitions (independent of the within-slice order): representative perm = 0.
  const SLICE1 = 495;
  const sliceMove = new Int32Array(SLICE1 * 18);
  for (let s = 0; s < SLICE1; s++) for (let m = 0; m < 18; m++) sliceMove[s * 18 + m] = (T.FRtoBR[s * 24 * 18 + m] / 24) | 0;
  T.slice4Move = new Int32Array(24 * 18);
  const slice4Move = T.slice4Move;
  for (let s = 0; s < 24; s++) for (let m = 0; m < 18; m++) slice4Move[s * 18 + m] = T.FRtoBR[s * 18 + m] % 24;
  const ALL = [];
  for (let m = 0; m < 18; m++) ALL.push(m);
  const bfs = (size, moves, next) => {
    const table = new Int16Array(size).fill(-1);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 0, done = 1;
    queue[tail++] = 0;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i] + 1;
      for (let k = 0; k < moves.length; k++) {
        const j = next(i, moves[k]);
        if (table[j] < 0) { table[j] = d; queue[tail++] = j; done++; }
      }
    }
    if (done !== size) throw new Error(`pruning table incomplete: ${done}/${size}`);
    return table;
  };
 
  T.sliceFlip = bfs(2048 * SLICE1, ALL, (i, m) => {
    const slice = i % SLICE1, flip = (i / SLICE1) | 0;
    return T.flip[flip * 18 + m] * SLICE1 + sliceMove[slice * 18 + m];
  });
 
  T.sliceTwist = bfs(2187 * SLICE1, ALL, (i, m) => {
    const slice = i % SLICE1, twist = (i / SLICE1) | 0;
    return T.twist[twist * 18 + m] * SLICE1 + sliceMove[slice * 18 + m];
  });
 
  for (const [key, coordTable] of [['p2URtoDF', T.URtoDF], ['p2URFtoDLF', T.URFtoDLF]]) {
    T[key] = bfs(20160 * 24 * 2, MOVES2, (i, m) => {
      const parity = i % 2;
      const slice4 = ((i / 2) | 0) % 24;
      const c = ((i / 48) | 0);
      return (coordTable[c * 18 + m] * 24 + slice4Move[slice4 * 18 + m]) * 2 + (parity ^ T.parityMove[m]);
    });
  }
  TABLES_READY = true;
}

// ---------------------------------------------------------------- the search
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  }
  return out;
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3)),
);

/**
 * Shortest solution of `cube` found within `maxLength` moves and `nodes` search
 * nodes (deterministic: nodes, never the clock). Two-phase IDA*: phase 1 reaches
 * the subgroup G1 (all corners/edges oriented, middle edges in the middle slice),
 * phase 2 solves inside G1. Returns {moves, nodes} with moves null when none fits.
 */
export function solve(cube, { maxLength = 22, nodes = Infinity } = {}) {
  initTables();
  const flip0 = flipCoord.get(cube);
  const twist0 = twistCoord.get(cube);
  const frtobr0 = FRtoBR.get(cube);
  const parity0 = cornerParity(cube);
  const urftodlf0 = URFtoDLF.get(cube);
  const urtoul0 = URtoUL.get(cube);
  const ubtodf0 = UBtoDF.get(cube);
  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;
  const SLICE1 = 495;
  const dist1 = (flip, twist, frtobr) =>
    Math.max(T.sliceFlip[flip * SLICE1 + ((frtobr / 24) | 0)], T.sliceTwist[twist * SLICE1 + ((frtobr / 24) | 0)]);
  const dist2 = (urtodf, urftodlf, slice4, parity) =>
    Math.max(T.p2URtoDF[(urtodf * 24 + slice4) * 2 + parity], T.p2URFtoDLF[(urftodlf * 24 + slice4) * 2 + parity]);

  function phase2(depth, togo, urtodf, urftodlf, slice4, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, slice4, parity) === 0;
    if (dist2(urtodf, urftodlf, slice4, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.slice4Move[slice4 * 18 + m], parity ^ T.parityMove[m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1, urftodlf, frtobr, parity, urtoul, ubtodf) {
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const slice4 = frtobr % 24;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, slice4, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, slice4, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, frtobr, urftodlf, urtoul, ubtodf, parity, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, frtobr) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth, urftodlf, frtobr, parity, urtoul, ubtodf);
      }
      return;
    }
    if (dist1(flip, twist, frtobr) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], T.FRtoBR[frtobr * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.URtoUL[urtoul * 18 + m], T.UBtoDF[ubtodf * 18 + m], parity ^ T.parityMove[m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, frtobr0, urftodlf0, urtoul0, ubtodf0, parity0, 6);
  }
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ---------------------------------------------------------------- orientations
// A whole-cube rotation, as a permutation of the 54 facelets (from the 3D
// geometry: a facelet is its face's outward normal plus its position) followed
// by relabelling the colours so the centres sit on their own faces again.
const NORMAL = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
function faceletPos(face, r, c) {
  switch (face) {
    case 'U': return [c - 1, 1, r - 1];
    case 'R': return [1, 1 - r, 1 - c];
    case 'F': return [c - 1, 1 - r, 1];
    case 'D': return [c - 1, -1, 1 - r];
    case 'L': return [-1, 1 - r, c - 1];
    default: return [1 - c, 1 - r, -1];
  }
}
function faceletRC(face, p) {
  const [x, y, z] = p;
  switch (face) {
    case 'U': return [z + 1, x + 1];
    case 'R': return [1 - y, 1 - z];
    case 'F': return [1 - y, x + 1];
    case 'D': return [1 - z, x + 1];
    case 'L': return [1 - y, z + 1];
    default: return [1 - y, 1 - x];
  }
}
const NORM2FACE = { '0,1,0': 'U', '1,0,0': 'R', '0,0,1': 'F', '0,-1,0': 'D', '-1,0,0': 'L', '0,0,-1': 'B' };
// Rotations: A rolls about the F/B axis (U->R, R->D, D->L, L->U); B rolls about
// the R/L axis (U->F, F->D, D->B, B->U). Together with the identity they put
// each of the three opposite-face pairs on the vertical axis.
const ROTS = {
  A: ([x, y, z]) => [y, -x, z],
  B: ([x, y, z]) => [x, -z, y],
  I: ([x, y, z]) => [x, y, z],
};
const RMAP = {
  I: { U: 'U', R: 'R', F: 'F', D: 'D', L: 'L', B: 'B' },
  A: { U: 'R', R: 'D', F: 'F', D: 'L', L: 'U', B: 'B' },
  B: { U: 'F', R: 'R', F: 'D', D: 'B', L: 'L', B: 'U' },
};
function rotateFacelets(s, rotName) {
  const rot = ROTS[rotName];
  const idx = (face, r, c) => 9 * FACES.indexOf(face) + r * 3 + c;
  const p = new Array(54);
  for (const f of FACES) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const nf = NORM2FACE[String(rot(NORMAL[f]))];
        const [nr, nc] = faceletRC(nf, rot(faceletPos(f, r, c)));
        p[idx(nf, nr, nc)] = idx(f, r, c);
      }
    }
  }
  let out = '';
  for (let i = 0; i < 54; i++) out += s[p[i]];
  return out;
}
const relabel = (s, m) => [...s].map((c) => m[c]).join('');
const invertMap = (m) => { const o = {}; for (const k in m) o[m[k]] = k; return o; };
export function rotatedFacelets(s, rotName) {
  return rotName === 'I' ? s : relabel(rotateFacelets(s, rotName), RMAP[rotName]);
}
export function mapMovesBack(names, rotName) {
  if (rotName === 'I') return names;
  const inv = invertMap(RMAP[rotName]);
  return names.map((m) => inv[m[0]] + m.slice(1));
}

/** Solve one cube as well as the node budget allows: the original and its
 * inverse, each in the three axis orientations, keeping the shortest. */
export function solveBest(cube, nodesFirst = 20000000, nodesRest = 7000000) {
  initTables();
  const variants = [];
  for (const tag of ['', 'inv']) {
    const base = tag === 'inv' ? invertCube(cube) : cube;
    for (const rot of ['I', 'A', 'B']) variants.push([tag, rot, base]);
  }
  let best = null;
  let bestLen = 23;
  for (let vi = 0; vi < variants.length; vi++) {
    const [tag, rot, base] = variants[vi];
    const s = rotatedFacelets(base.toFacelets(), rot);
    const c = Cube.fromFacelets(s);
    if (c === null) continue;
    const maxLength = best === null ? 22 : bestLen - 1;
    const budget = vi === 0 ? nodesFirst : nodesRest;
    const { moves } = solve(c, { maxLength, nodes: budget });
    if (moves === null) continue;
    let names = moves.map(moveName);
    names = mapMovesBack(names, rot);
    if (tag === 'inv') names = invertMoves(names);
    if (names.length < bestLen) { best = names; bestLen = names.length; }
  }
  if (best === null) {
    // Last resort for a pathological cube: one deep search in the identity
    // orientation. Bounded by nodes, so the run stays deterministic.
    const { moves } = solve(cube, { maxLength: 22, nodes: 150000000 });
    if (moves !== null) best = moves.map(moveName);
  }
  return best;
}

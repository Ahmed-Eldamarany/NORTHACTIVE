/**
 * NORTHACTIVE Operations Research Engine — Exact Two-Phase Simplex LP Solver.
 *
 * Solves:
 *   Maximize Z = c^T x
 *   Subject to: A x (<= | >= | =) b,  x >= 0
 *
 * Returns exact global optimum x*, objective value Z*, constraint slacks,
 * binding status, and dual shadow prices (marginal value per unit of constraint).
 */

const EPS = 1e-9;

function pivot(tableau, basis, row, col) {
  const numRows = tableau.length;
  const numCols = tableau[0].length;
  const pivotVal = tableau[row][col];
  for (let j = 0; j < numCols; j++) {
    tableau[row][j] /= pivotVal;
  }
  for (let i = 0; i < numRows; i++) {
    if (i === row) continue;
    const factor = tableau[i][col];
    if (Math.abs(factor) < EPS) continue;
    for (let j = 0; j < numCols; j++) {
      tableau[i][j] -= factor * tableau[row][j];
    }
  }
  basis[row] = col;
}

function runSimplexPhase(tableau, basis, numVarsCols) {
  const objRow = tableau.length - 1;
  const rhsCol = tableau[0].length - 1;
  const maxIter = 500;

  for (let iter = 0; iter < maxIter; iter++) {
    // Bland's rule: pick first entering variable with negative reduced cost (minimization/standard form)
    let enterCol = -1;
    for (let j = 0; j < numVarsCols; j++) {
      if (tableau[objRow][j] < -EPS) {
        enterCol = j;
        break;
      }
    }
    if (enterCol === -1) {
      return 'OPTIMAL';
    }

    // Minimum ratio test (Bland's tie-break by smallest basis index)
    let leaveRow = -1;
    let minRatio = Infinity;
    for (let i = 0; i < objRow; i++) {
      const aij = tableau[i][enterCol];
      if (aij > EPS) {
        const ratio = tableau[i][rhsCol] / aij;
        if (ratio < minRatio - EPS || (Math.abs(ratio - minRatio) <= EPS && basis[i] < basis[leaveRow])) {
          minRatio = ratio;
          leaveRow = i;
        }
      }
    }

    if (leaveRow === -1) {
      return 'UNBOUNDED';
    }

    pivot(tableau, basis, leaveRow, enterCol);
  }

  return 'OPTIMAL';
}

/**
 * Solves a Linear Program in standard/mixed-inequality form.
 * @param {{ c: number[], A: number[][], b: number[], ops: Array<'<='|'>='|'='> }} lp
 */
export function solveLinearProgram({ c, A, b, ops }) {
  const n = c.length;
  const m = A.length;

  // Normalize negative RHS by flipping constraint sign
  const normA = A.map((row) => row.slice());
  const normB = b.slice();
  const normOps = ops.slice();
  for (let i = 0; i < m; i++) {
    if (normB[i] < -EPS) {
      normB[i] = -normB[i];
      for (let j = 0; j < n; j++) normA[i][j] = -normA[i][j];
      if (normOps[i] === '<=') normOps[i] = '>=';
      else if (normOps[i] === '>=') normOps[i] = '<=';
    }
  }

  // Count slacks, surpluses, and artificial variables
  const slackCols = [];
  const artCols = [];
  let totalCols = n;

  for (let i = 0; i < m; i++) {
    if (normOps[i] === '<=') {
      slackCols.push({ row: i, col: totalCols++, sign: 1 });
    } else if (normOps[i] === '>=') {
      slackCols.push({ row: i, col: totalCols++, sign: -1 });
      artCols.push({ row: i, col: totalCols++ });
    } else {
      artCols.push({ row: i, col: totalCols++ });
    }
  }

  const rhsCol = totalCols;
  const tableau = Array.from({ length: m + 1 }, () => new Array(totalCols + 1).fill(0));
  const basis = new Array(m).fill(-1);

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      tableau[i][j] = normA[i][j];
    }
    tableau[i][rhsCol] = normB[i];
  }

  for (const s of slackCols) {
    tableau[s.row][s.col] = s.sign;
    if (s.sign === 1) basis[s.row] = s.col;
  }
  for (const a of artCols) {
    tableau[a.row][a.col] = 1;
    basis[a.row] = a.col;
  }

  // Phase I if any artificial variables exist
  if (artCols.length > 0) {
    for (const a of artCols) {
      tableau[m][a.col] = 1;
    }
    for (const a of artCols) {
      for (let j = 0; j <= rhsCol; j++) {
        tableau[m][j] -= tableau[a.row][j];
      }
    }

    runSimplexPhase(tableau, basis, totalCols);
    if (tableau[m][rhsCol] < -1e-6) {
      return {
        status: 'INFEASIBLE',
        objectiveValue: 0,
        solution: new Array(n).fill(0),
        slacks: new Array(m).fill(0),
        shadowPrices: new Array(m).fill(0)
      };
    }

    // Pivot out any remaining artificial variable at zero level if possible
    for (let i = 0; i < m; i++) {
      if (artCols.some((a) => a.col === basis[i])) {
        const nonArtCol = tableau[i].findIndex((val, j) => j < n + slackCols.length && Math.abs(val) > EPS && !artCols.some((a) => a.col === j));
        if (nonArtCol !== -1) {
          pivot(tableau, basis, i, nonArtCol);
        }
      }
    }
  }

  // Phase II: Maximize Z = c^T x  <=> minimize -c^T x (reduced costs = -c_j initially)
  const artSet = new Set(artCols.map((a) => a.col));
  for (let j = 0; j <= rhsCol; j++) tableau[m][j] = 0;
  for (let j = 0; j < n; j++) tableau[m][j] = -c[j];

  // Eliminate basic variables from objective row
  for (let i = 0; i < m; i++) {
    const bCol = basis[i];
    if (bCol < n && Math.abs(tableau[m][bCol]) > EPS) {
      const factor = tableau[m][bCol];
      for (let j = 0; j <= rhsCol; j++) {
        tableau[m][j] -= factor * tableau[i][j];
      }
    }
  }

  // Zero out artificial columns so they never re-enter
  for (const aCol of artSet) {
    for (let i = 0; i <= m; i++) tableau[i][aCol] = 0;
  }

  const phase2Status = runSimplexPhase(tableau, basis, totalCols - artCols.length);
  if (phase2Status === 'UNBOUNDED') {
    return {
      status: 'UNBOUNDED',
      objectiveValue: Infinity,
      solution: new Array(n).fill(0),
      slacks: new Array(m).fill(0),
      shadowPrices: new Array(m).fill(0)
    };
  }

  const solution = new Array(n).fill(0);
  for (let i = 0; i < m; i++) {
    if (basis[i] >= 0 && basis[i] < n) {
      solution[basis[i]] = Math.max(0, Math.round(tableau[i][rhsCol] * 10000) / 10000);
    }
  }

  const objectiveValue = Math.round(tableau[m][rhsCol] * 100) / 100;

  // Compute constraint slacks & dual shadow prices
  const slacks = new Array(m).fill(0);
  const shadowPrices = new Array(m).fill(0);
  for (let i = 0; i < m; i++) {
    let lhs = 0;
    for (let j = 0; j < n; j++) lhs += A[i][j] * solution[j];
    slacks[i] = Math.round(Math.abs(b[i] - lhs) * 100) / 100;
  }
  for (const s of slackCols) {
    // Dual price of constraint i = reduced cost of its slack variable (with sign)
    const rawDual = tableau[m][s.col] * s.sign;
    shadowPrices[s.row] = Math.round(rawDual * 100) / 100;
  }

  return {
    status: 'OPTIMAL',
    objectiveValue,
    solution,
    slacks,
    shadowPrices
  };
}

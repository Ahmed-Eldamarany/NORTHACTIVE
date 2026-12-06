import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { solveLinearProgram } from '../src/modules/analytics/or-solver.js';

describe('Operations Research — Exact Two-Phase Simplex LP Solver', () => {
  it('solves a multi-department LP to the exact global optimum', () => {
    // Maximize Z = 40*x1 + 30*x2
    // s.t.  2*x1 + 1*x2 <= 100  (Finance budget)
    //       1*x1 + 1*x2 <= 80   (Warehouse capacity)
    //       x1 <= 40, x2 <= 60  (Demand caps)
    // Optimal: x1 = 20, x2 = 60 => Z* = 40*20 + 30*60 = 2600
    const res = solveLinearProgram({
      c: [40, 30],
      A: [
        [2, 1],
        [1, 1],
        [1, 0],
        [0, 1]
      ],
      b: [100, 80, 40, 60],
      ops: ['<=', '<=', '<=', '<=']
    });

    assert.equal(res.status, 'OPTIMAL');
    assert.equal(res.objectiveValue, 2600);
    assert.deepEqual(res.solution, [20, 60]);
    assert.equal(res.slacks[0], 0);
    assert.equal(res.slacks[1], 0);
  });

  it('handles >= SLA constraints via Two-Phase Simplex and detects infeasibility', () => {
    // Feasible with >=
    const feasible = solveLinearProgram({
      c: [50, 40],
      A: [
        [10, 8],
        [1, 0],
        [0, 1]
      ],
      b: [200, 5, 10],
      ops: ['<=', '>=', '>=']
    });
    assert.equal(feasible.status, 'OPTIMAL');
    assert.ok(feasible.solution[0] >= 5);
    assert.ok(feasible.solution[1] >= 10);

    // Infeasible when >= exceeds <= budget
    const infeasible = solveLinearProgram({
      c: [50, 40],
      A: [
        [10, 8],
        [1, 0],
        [0, 1]
      ],
      b: [100, 10, 10],
      ops: ['<=', '>=', '>=']
    });
    assert.equal(infeasible.status, 'INFEASIBLE');
  });
});

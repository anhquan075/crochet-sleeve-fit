(function (root) {
  "use strict";

  const units = { cm: { swatch: 10, cm: 1 }, in: { swatch: 4, cm: 2.54 } };
  const maxSwatchRows = 100;

  function maxCheckpointRows(input) {
    return Math.ceil(1.5 * input.length * maxSwatchRows / units[input.unit].swatch);
  }

  function validCheckpointRows(input, rows) {
    return Number.isInteger(rows) && rows >= 1 && rows <= maxCheckpointRows(input);
  }

  function compareCheckpoint(input, check, rows, width) {
    return {
      within: Math.abs(width - check.width) * units[input.unit].cm <= 1 && Math.abs(rows - check.row) <= 2,
      validRows: validCheckpointRows(input, rows),
      validWidth: width > 0 && width <= check.width * 2.5,
    };
  }

  function repeatOptions(raw, multiple, extra) {
    const minStep = Math.max(0, Math.ceil((1 - extra) / multiple));
    const index = (raw - extra) / multiple;
    const lower = Math.floor(index + 1e-9);
    const upper = Math.max(minStep, Math.ceil(index - 1e-9));
    return {
      lower: lower >= minStep ? lower * multiple + extra : null,
      upper: upper * multiple + extra,
    };
  }

  function closestEnd(raw, start, multiple, extra, rows) {
    const span = rows * 2;
    const min = Math.max(1, start - span);
    const max = start + span;
    const period = multiple % 2 ? 2 * multiple : multiple;
    const offset = extra + (multiple % 2 ? Math.abs((start - extra) % 2) * multiple : 0);
    const low = Math.max(0, Math.ceil((min - offset) / period));
    const high = Math.floor((max - offset) / period);
    if (low > high) return null;
    const step = Math.round((raw - offset) / period);
    return offset + Math.max(low, Math.min(high, step)) * period;
  }

  function fitPair(cuff, arm, multiple, extra, rows = Infinity) {
    let best;
    const epsilon = 1e-9;
    const first = extra || multiple;
    const last = Math.max(first, cuff, arm) + 2 * multiple;
    for (let start = first; start <= last; start += multiple) {
      const end = closestEnd(arm, start, multiple, extra, rows);
      const error = Math.abs(start - cuff) + Math.abs(end - arm);
      if (!best || error < best.error - epsilon ||
          (Math.abs(error - best.error) <= epsilon && start >= cuff && best.cuff < cuff)) {
        best = { cuff: start, arm: end, error };
      }
    }
    return best;
  }

  function schedule(start, finish, firstWorked, totalRows) {
    const count = Math.abs(finish - start) / 2;
    const step = Math.sign(finish - start) * 2;
    const first = Math.max(2, firstWorked + 1);
    const available = Math.max(0, totalRows - first + 1);
    if (count > available) throw new Error("There aren't enough rows for two-stitch shaping. Check the measurements or use a different construction.");
    const plainEnd = Math.min(3, Math.max(0, available - 2 * count));
    const span = available - plainEnd;
    const steps = Array.from({ length: count }, (_, i) => ({
      row: first + Math.floor((i + 1) * span / (count + 1)),
      delta: step,
      stitches: start + (i + 1) * step,
    }));
    const dense = steps.some((entry, i) => i > 0 && entry.row - steps[i - 1].row < 2);
    return { steps, dense };
  }

  function stitchesAt(plan, row) {
    let stitches = plan.start;
    for (const step of plan.steps) {
      if (step.row > row) break;
      stitches = step.stitches;
    }
    return stitches;
  }

  function calculate(input) {
    const scale = units[input.unit];
    const fields = ["gaugeSt", "gaugeRows", "arm", "cuff", "length", "armEase", "cuffEase", "multiple", "extra", "seam"];
    if (!scale || fields.some(field => !Number.isFinite(input[field]))) throw new Error("Enter a number for each measurement.");
    if (input.gaugeSt < 2 || input.gaugeSt > 100 || input.gaugeRows < 2 || input.gaugeRows > maxSwatchRows ||
        [input.arm, input.cuff, input.length].some(n => n * scale.cm < 3 || n * scale.cm > 150)) {
      throw new Error("Those measurements look unusual for an adult sleeve. Check the units, gauge and dimensions.");
    }
    if (!Number.isInteger(input.multiple) || input.multiple < 1 || input.multiple > 100 ||
        !Number.isInteger(input.extra) || input.extra < 0 || input.extra > 50 ||
        !Number.isInteger(input.seam) || input.seam < 0 || input.seam > 20) throw new Error("Check the stitch multiple, extra stitches and seam allowance.");
    const cuffTarget = input.cuff + input.cuffEase;
    const armTarget = input.arm + input.armEase;
    if (cuffTarget <= 0 || armTarget <= 0) throw new Error("The finished circumference must be greater than zero after ease.");
    if (Math.max(cuffTarget, armTarget) * scale.cm > 150) throw new Error("Check your ease: the finished circumference looks unusually large.");
    const seam = input.construction === "flat" ? input.seam : 0;
    const stRate = input.gaugeSt / scale.swatch;
    const rowRate = input.gaugeRows / scale.swatch;
    const cuffRaw = cuffTarget * stRate;
    const armRaw = armTarget * stRate;
    const totalRows = Math.max(1, Math.round(input.length * rowRate));
    const pair = fitPair(cuffRaw, armRaw, input.multiple, input.extra, totalRows - 1);
    const unconstrained = fitPair(cuffRaw, armRaw, input.multiple, input.extra);
    const bottomUp = input.direction === "bottom";
    const start = (bottomUp ? pair.cuff : pair.arm) + seam;
    const finish = (bottomUp ? pair.arm : pair.cuff) + seam;
    return {
      cuffTarget, armTarget, cuffRaw, armRaw, seam, stRate, rowRate, start, finish, totalRows,
      rowLimited: pair.error > unconstrained.error + 1e-9,
      ...schedule(start, finish, 0, totalRows),
      firstRows: Math.min(totalRows, Math.max(1, Math.round(totalRows / 2)), Math.max(1, Math.round(5 / scale.cm * rowRate))),
    };
  }

  function checkpoints(plan) {
    return [
      { number: 1, row: Math.min(plan.firstRows, plan.steps[1]?.row ?? Infinity) },
      { number: 2, row: Math.max(1, Math.ceil(plan.totalRows / 2)) },
      { number: 3, row: plan.totalRows },
    ];
  }

  function recalculate(plan, input, row, laidFlat, workedLength) {
    if (!validCheckpointRows(input, row) || !(laidFlat > 0) || !(workedLength > 0 && workedLength < input.length)) {
      throw new Error("For a remaining plan, enter a plausible row count, a positive width, and a worked length shorter than the target sleeve length.");
    }
    const startNow = stitchesAt(plan, row);
    const stRate = (startNow - plan.seam) / (2 * laidFlat);
    const rowRate = row / workedLength;
    const { swatch } = units[input.unit];
    if (stRate * swatch < 2 || stRate * swatch > 100 || rowRate * swatch < 2 || rowRate * swatch > maxSwatchRows) {
      throw new Error("The measured gauge looks unusual. Check that you measured flat width and length in the selected units, excluding the cuff band.");
    }
    const raw = (input.direction === "bottom" ? plan.armTarget : plan.cuffTarget) * stRate;
    const totalRows = row + Math.max(1, Math.round((input.length - workedLength) * rowRate));
    const usableStitches = startNow - plan.seam;
    const best = closestEnd(raw, usableStitches, input.multiple, input.extra, totalRows - row);
    if (best === null) throw new Error("There aren’t enough rows to reach any valid stitch repeat from the fabric already worked. Recheck the length or use a different construction.");
    const unconstrained = closestEnd(raw, usableStitches, input.multiple, input.extra, Infinity);
    const rowLimited = Math.abs(best - raw) > Math.abs(unconstrained - raw) + 1e-9;
    const finish = best + plan.seam;
    const { steps, dense } = schedule(startNow, finish, row, totalRows);
    return { ...plan, stRate, rowRate, finish, totalRows, dense, rowLimited, revisedAt: row, workedLength,
      steps: [...plan.steps.filter(step => step.row <= row), ...steps] };
  }

  const math = { units, maxCheckpointRows, compareCheckpoint, repeatOptions, fitPair, schedule, stitchesAt, calculate, checkpoints, recalculate };
  if (typeof module !== "undefined" && module.exports) module.exports = math;
  else root.SleeveMath = math;
})(globalThis);

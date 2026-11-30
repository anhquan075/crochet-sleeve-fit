(function (root) {
  "use strict";

  const units = { cm: { swatch: 10, cm: 1 }, in: { swatch: 4, cm: 2.54 } };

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

  function nearby(raw, multiple, extra) {
    const { lower, upper } = repeatOptions(raw, multiple, extra);
    const counts = [lower, upper, upper + multiple].filter(n => n !== null);
    if (lower !== null && lower - multiple > 0 && lower - multiple >= extra) counts.push(lower - multiple);
    return [...new Set(counts)];
  }

  function fitPair(cuff, arm, multiple, extra) {
    const pairs = nearby(cuff, multiple, extra).flatMap(a => nearby(arm, multiple, extra)
      .filter(b => (b - a) % 2 === 0)
      .map(b => ({ cuff: a, arm: b, error: Math.abs(a - cuff) + Math.abs(b - arm) })));
    return pairs.sort((a, b) => a.error - b.error)[0];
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
    if (input.gaugeSt < 2 || input.gaugeSt > 100 || input.gaugeRows < 2 || input.gaugeRows > 100 ||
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
    const pair = fitPair(cuffRaw, armRaw, input.multiple, input.extra);
    const bottomUp = input.direction === "bottom";
    const start = (bottomUp ? pair.cuff : pair.arm) + seam;
    const finish = (bottomUp ? pair.arm : pair.cuff) + seam;
    const totalRows = Math.max(1, Math.round(input.length * rowRate));
    return {
      cuffTarget, armTarget, cuffRaw, armRaw, seam, stRate, rowRate, start, finish, totalRows,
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
    if (!Number.isInteger(row) || row < 1 || row > plan.totalRows || !(laidFlat > 0) || !(workedLength > 0 && workedLength < input.length)) {
      throw new Error("For a remaining plan, enter completed rows through the last planned row and a worked length shorter than the target sleeve length.");
    }
    const startNow = stitchesAt(plan, row);
    const stRate = (startNow - plan.seam) / (2 * laidFlat);
    const rowRate = row / workedLength;
    const { swatch } = units[input.unit];
    if (stRate * swatch < 2 || stRate * swatch > 100 || rowRate * swatch < 2 || rowRate * swatch > 100) {
      throw new Error("The measured gauge looks unusual. Check that you measured flat width and length in the selected units, excluding the cuff band.");
    }
    const raw = (input.direction === "bottom" ? plan.armTarget : plan.cuffTarget) * stRate;
    const candidates = nearby(raw, input.multiple, input.extra).filter(n => (n + plan.seam - startNow) % 2 === 0);
    const finish = candidates.sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0] + plan.seam;
    const totalRows = row + Math.max(1, Math.round((input.length - workedLength) * rowRate));
    const { steps, dense } = schedule(startNow, finish, row, totalRows);
    return { ...plan, stRate, rowRate, finish, totalRows, dense, revisedAt: row, workedLength,
      steps: [...plan.steps.filter(step => step.row <= row), ...steps] };
  }

  const math = { units, repeatOptions, fitPair, schedule, stitchesAt, calculate, checkpoints, recalculate };
  if (typeof module !== "undefined" && module.exports) module.exports = math;
  else root.SleeveMath = math;
})(globalThis);

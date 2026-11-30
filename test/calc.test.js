const assert = require("node:assert/strict");
const { test } = require("node:test");
const m = require("../calc.js");
const pattern = require("../pattern.js");

const sample = { unit: "cm", gaugeSt: 17, gaugeRows: 12, cuff: 52, arm: 60, length: 45,
  armEase: 0, cuffEase: 0, multiple: 6, extra: 2, seam: 0, direction: "bottom", construction: "round" };

test("pattern reader extracts labelled sleeve values and converts the swatch", () => {
  assert.deepEqual(pattern.extract(
    "Gauge: 8.5 sts × 6 rows over 5 cm\nCuff: 20 cm (34 sts); Armhole: 38 cm (64 sts)\nSleeve length: 42 cm\n50 rounds total. Stitch repeat: 6 + 2\nWork in the round"),
  { unit: "cm", gaugeSt: 17, gaugeRows: 12, cuffSts: 34, armSts: 64, cuff: 20,
    arm: 38, length: 42, rounds: 50, multiple: 6, extra: 2 });
  assert.deepEqual(pattern.extract("Gauge: 16 stitches per 4 inches; Cuff: 20.32 cm\nWork 8 rounds"), { unit: "in", gaugeSt: 16, cuff: 8 });
  assert.deepEqual(pattern.extract("Repeat the border as set."), {});
  assert.deepEqual(pattern.extract("Cuff flat width: 12 cm; Armhole: 24 cm across"), {});
  assert.deepEqual(pattern.extract("Cuff: 10 cm (laid flat)"), {});
  assert.deepEqual(pattern.extract("Cuff width: 10 cm\nCuff circumference: 20 cm"), { unit: "cm", cuff: 20 });
  assert.deepEqual(pattern.extract("Cuff circumference: 20 cm\nCuff width: 10 cm"), { unit: "cm", cuff: 20 });
  assert.deepEqual(pattern.extract("Cuff: 20 cm (8 in)"), { unit: "cm", cuff: 20 });
  const unlikeUnits = [];
  assert.deepEqual(pattern.extract("Cuff: 20 cm (9 in)", unlikeUnits), {});
  assert.deepEqual(unlikeUnits, ["cuff"]);
  assert.deepEqual(pattern.extract("Cuff: 34 sts worked for 5 cm; Armhole: 19 cm deep"), { cuffSts: 34 });
  assert.deepEqual(pattern.extract("Cuff measures 20 cm around; Armhole circumference: 38 cm"),
    { unit: "cm", cuff: 20, arm: 38 });
  assert.deepEqual(pattern.extract("Cuff width: 10 cm (20 cm circumference); Armhole width: 19 cm (38 cm around)"),
    { unit: "cm", cuff: 20, arm: 38 });
  assert.deepEqual(pattern.extract("Cuff circumference: (20 cm); Sleeve length: (42 cm)"),
    { unit: "cm", cuff: 20, length: 42 });
  assert.deepEqual(pattern.extract("Cuff circumference: 20 cm (fits a wrist 16 cm around)"),
    { unit: "cm", cuff: 20 });
  assert.deepEqual(pattern.extract("Cuff circumference: 20 cm (18 cm around)"), { unit: "cm", cuff: 20 });
  assert.deepEqual(pattern.extract("Cuff: 7¾″"), { unit: "in", cuff: 7.75 });
  assert.deepEqual(pattern.extract("Cuff flat width: 10 cm (20 cm circumference)"), { unit: "cm", cuff: 20 });
  assert.deepEqual(pattern.extract("Cuff: 34 sts (20 cm)"), { unit: "cm", cuffSts: 34, cuff: 20 });
  assert.deepEqual(pattern.extract("Sleeve length: 50 rows (42 cm)"), { unit: "cm", length: 42, rounds: 50 });
  assert.deepEqual(pattern.extract("Sleeve length: 16½ in (48 rnds)"),
    { unit: "in", length: 16.5, rounds: 48 });
});

test("pattern reader keeps fractions and decimal commas but skips size ranges", () => {
  const ranges = [];
  assert.deepEqual(pattern.extract("Cuff: 7½ inches; Armhole: 18–22 cm; Sleeve length: 20,5 cm", ranges),
    { unit: "in", cuff: 7.5, length: 8.071 });
  assert.deepEqual(ranges, ["arm"]);
  assert.deepEqual(pattern.extract("Cuff: 7¼ in; Armhole: 9¾ in"), { unit: "in", cuff: 7.25, arm: 9.75 });
  const cuffRanges = [];
  assert.deepEqual(pattern.extract("Cuff: 20 cm (ribbing: 4–5 cm)", cuffRanges), { unit: "cm", cuff: 20 });
  assert.deepEqual(cuffRanges, []);
  assert.deepEqual(pattern.extract("Cuff width: 10 cm (18–22 cm around)", cuffRanges), {});
  assert.deepEqual(cuffRanges, ["cuff"]);
  const stitchedRanges = [];
  assert.deepEqual(pattern.extract("Cuff: 34 sts (18–22 cm); Armhole: 64 sts (14 to 16 in)", stitchedRanges),
    { cuffSts: 34, armSts: 64 });
  assert.deepEqual(stitchedRanges, ["cuff", "arm"]);
  const stitchCountRanges = [];
  assert.deepEqual(pattern.extract("Cuff: 34–38 sts", stitchCountRanges), {});
  assert.deepEqual(stitchCountRanges, ["cuffSts"]);
  const rowRanges = [];
  assert.deepEqual(pattern.extract("Total rows: 50–54", rowRanges), {});
  assert.deepEqual(rowRanges, ["rounds"]);
  assert.deepEqual(pattern.extract("50 to 54 rows in all"), {});
});

test("pattern reader distinguishes stitch multiples from repeat instructions", () => {
  assert.deepEqual(pattern.extract("Repeat 6 times; Repeat 4 rows."), {});
  assert.deepEqual(pattern.extract("Work a repeat of 6 rows; a repeat of 4 rnds; a repeat of 3 rounds; a repeat of 2 times."), {});
  assert.deepEqual(pattern.extract("Work a repeat of 6 rows; stitch multiple: 4 + 1."), { multiple: 4, extra: 1 });
  assert.deepEqual(pattern.extract("Work a multiple of 6 (+2)"), { multiple: 6, extra: 2 });
  assert.deepEqual(pattern.extract("Use a repeat of 4 + 1 sts"), { multiple: 4, extra: 1 });
  assert.deepEqual(pattern.extract("Body plus seam: 64 + 2 sts"), {});
  assert.deepEqual(pattern.extract("Stitch multiple: 6 + 2"), { multiple: 6, extra: 2 });
  assert.deepEqual(pattern.extract("Stitch multiple of 6\n(+2)"), { multiple: 6, extra: 2 });
  assert.deepEqual(pattern.extract("Cuff: 20 cm, repeat: 6 + 2 sts"), { unit: "cm", cuff: 20, multiple: 6, extra: 2 });
});

test("pattern reader separates whole-sleeve values from sub-parts and conflicting candidates", () => {
  assert.deepEqual(pattern.extract("Sleeve length: 50 rows including 5 cm of ribbing"), { rounds: 50 });
  assert.deepEqual(pattern.extract("Sleeve length: 42 cm including cuff ribbing (8 rounds)"), { unit: "cm", length: 42 });
  assert.deepEqual(pattern.extract("Sleeve length: 42 cm; Cuff ribbing: 8 rounds total"), { unit: "cm", length: 42 });
  assert.deepEqual(pattern.extract("Sleeve length: 42 cm (ribbing: 5 cm; 8 rounds total)"), { unit: "cm", length: 42 });
  assert.deepEqual(pattern.extract("Armhole: 38 cm (arm 32 cm around) (64 sts)"), { unit: "cm", arm: 38, armSts: 64 });
  const ranges = [];
  assert.deepEqual(pattern.extract("Cuff circumference: 20 cm (34–38 sts depending on gauge)", ranges),
    { unit: "cm", cuff: 20 });
  assert.deepEqual(ranges, ["cuffSts"]);
  assert.deepEqual(pattern.extract("Cuff: 34sts"), { cuffSts: 34 });
  assert.deepEqual(pattern.extract("Cuff: 20 cm around the wrist (34 sts)"), { unit: "cm", cuffSts: 34, cuff: 20 });
  const ambiguous = [];
  assert.deepEqual(pattern.extract("Cuff: 20 cm or 22 cm (34 sts or 38 sts)\nSleeve length: 50 rows or 54 rows", ambiguous), {});
  assert.deepEqual(ambiguous, ["cuff", "cuffSts", "rounds"]);
  assert.deepEqual(pattern.extract("Construction: flat; Sleeve length: 48 rounds"), { rounds: 48 });
  assert.deepEqual(pattern.extract("Work flat for the cuff, then join and work in the round\nSleeve length: 42 cm"),
    { unit: "cm", length: 42 });
  assert.deepEqual(pattern.extract("Work flat for the cuff\nSleeve length: 42 cm"), { unit: "cm", length: 42 });
});

test("local pattern extraction leaves sleeve construction for the user", () => {
  assert.deepEqual(pattern.extract("Work the sleeve flat, then join and work in the round for the cuff"), {});
  assert.deepEqual(pattern.extract("Work flat, do not work in the round"), {});
  assert.deepEqual(pattern.extract("Do not work in the round\nSleeve length: 42 cm"), { unit: "cm", length: 42 });
  assert.deepEqual(pattern.extract("Work flat for the cuff, then do not work in the round"), {});
  assert.deepEqual(pattern.extract("Work 4 setup rows flat, join and work in the round\nTotal rounds: 50"), { rounds: 50 });
});

test("pattern review retains imported construction without inferring it from the source", () => {
  const imported = pattern.validate(pattern.parseJSON('{"construction":"flat","cuffSts":34}'));
  assert.deepEqual(pattern.reviewCandidate(imported, "Cuff: 34 sts", []), { construction: "flat", cuffSts: 34 });
  assert.deepEqual(pattern.reviewCandidate(imported, "Work in the round", []), { construction: "flat", cuffSts: 34 });
});

test("pattern JSON accepts only supported, bounded inputs and flags calculator mismatches", () => {
  const reference = pattern.validate(pattern.parseJSON('```json\n{"unit":"cm","gaugeSt":"17","armSts":64,"rounds":52,"length":999,"email":"ignored"}\n```'));
  assert.deepEqual(reference, { unit: "cm", armSts: 64, rounds: 52 });
  const input = { ...sample, gaugeSt: 18, cuff: 20, arm: 38, length: 42, multiple: 1, extra: 0 };
  assert.deepEqual(pattern.mismatches(reference, input, m.calculate(input)), [
    "Armhole: pattern says 64 sts; your plan gives 68 sts.",
    "Length: pattern says 52 rounds; your plan gives 50 rounds.",
  ]);
});

test("AI explanation guard rejects unseen numeric forms and permits existing values", () => {
  const facts = { cuffStitches: 36, armholeStitches: 68, totalRows: 50, stitchChange: 2, checkpoints: [6, 25, 50],
    rawCuffTarget: 35.7, rawArmholeTarget: 68.4, stitchMultiple: 4, extraStitches: 0, shapingRowLimit: 49 };
  const check = explanation => pattern.guardExplanation(JSON.stringify({ explanation }), facts);
  assert.equal(check("The cuff starts at 36 and the armhole ends at 68. Check at round 6."), "The cuff starts at 36 and the armhole ends at 68. Check at round 6.");
  assert.equal(check("Use the shaping schedule to widen the sleeve."), "Use the shaping schedule to widen the sleeve.");
  assert.equal(check("The cuff starts at 68 and the armhole ends at 36."), null);
  assert.equal(check("Cuff stitches: 50. Armhole stitches: 68."), null);
  assert.equal(check("36 stitches should work."), null);
  assert.equal(check("Total rows: 50. Stitch change: 2."), "Total rows: 50. Stitch change: 2.");
  const constraints = "Raw cuff target: 35.7; raw armhole target: 68.4. Stitch multiple: 4; extra stitches: 0; shaping row limit: 49.";
  assert.equal(check(constraints), constraints);
  assert.equal(check("Raw cuff target: 68.4."), null);
  for (const unsupported of ["64", "6/2", "fifty-one", "VIII", "٥١", "50.1", "−2", "minus 2", "6e2", "²3"]) {
    assert.equal(check("Stitch change: " + unsupported + "."), null, unsupported);
  }
  assert.equal(pattern.guardExplanation("not JSON", facts), null);
});

test("landing demo yields a sleeve plan and three checkpoints", () => {
  const p = m.calculate({ ...sample, cuff: 20, arm: 38, length: 42, multiple: 1, extra: 0 });
  assert.deepEqual([p.start, p.finish, p.totalRows], [34, 64, 50]);
  assert.deepEqual([1, 2, 3, 4, 5].map(row => m.stitchesAt(p, row)), [34, 34, 34, 36, 36]);
  assert.deepEqual(m.checkpoints(p).map(check => check.row), [6, 25, 50]);
  assert.ok(p.steps.every(step => step.delta === 2));
});

test("critique's raw counts, repeat alternatives and eight +2 rows", () => {
  const p = m.calculate(sample);
  assert.equal(p.cuffRaw.toFixed(1), "88.4");
  assert.deepEqual(m.repeatOptions(p.cuffRaw, 6, 2), { lower: 86, upper: 92 });
  assert.equal((86 / p.stRate).toFixed(1), "50.6");
  assert.equal((92 / p.stRate).toFixed(1), "54.1");
  assert.equal(p.start, 86);
  assert.equal(p.finish, 104);
  const s = m.schedule(86, 102, 0, 54);
  assert.equal(s.steps.length, 8);
  assert.ok(s.steps.every((step, index) => step.delta === 2 && step.stitches === 88 + index * 2));
});

test("top-down flats reverse the shaping and add seam separately from the repeat", () => {
  const p = m.calculate({ ...sample, direction: "top", construction: "flat", seam: 2 });
  assert.equal(p.start, 106);
  assert.equal(p.finish, 88);
  assert.ok(p.steps.every(step => step.delta === -2));
  assert.ok(p.steps.at(-1).row <= p.totalRows - 3);
  assert.equal(m.stitchesAt(p, p.totalRows), p.finish);
});

test("odd repeats select a compatible pair, exact and minimum repeats are handled", () => {
  assert.equal((m.fitPair(26, 29, 3, 2).arm - m.fitPair(26, 29, 3, 2).cuff) % 2, 0);
  assert.deepEqual(m.repeatOptions(26, 3, 2), { lower: 26, upper: 26 });
  assert.deepEqual(m.repeatOptions(2, 6, 4), { lower: null, upper: 4 });
});

test("equal fitting error favors a pair that does not undershoot the cuff", () => {
  assert.deepEqual(m.fitPair(30, 35, 5, 0), { cuff: 30, arm: 40, error: 5 });
  assert.deepEqual(m.fitPair(29, 35, 5, 0), { cuff: 25, arm: 35, error: 4 });
});

test("decimal fitting errors that differ only by floating-point noise tie", () => {
  const pair = m.fitPair(29.99, 34.99, 5, 0);
  assert.equal(pair.cuff, 30);
  assert.equal(pair.arm, 30);
});

test("inch gauge uses four inches and flags infeasible or dense schedules", () => {
  assert.equal(m.calculate({ ...sample, unit: "in", cuff: 8, arm: 14, length: 17 }).totalRows, 51);
  assert.throws(() => m.schedule(20, 50, 0, 4), /enough rows/);
  assert.equal(m.schedule(20, 28, 0, 5).dense, true);
});

test("checkpoint row bounds allow a realistic overrun but reject impossible counts", () => {
  const input = { ...sample, length: 42 };
  const p = m.calculate(input);
  assert.equal(p.totalRows, 50);
  assert.ok(56 <= m.maxCheckpointRows(input));
  assert.ok(999 > m.maxCheckpointRows(input));
  assert.ok(999 > m.maxCheckpointRows({ ...input, unit: "in", length: 42 / 2.54 }));
});

test("a 56-row report for a 50-row checkpoint is valid but outside tolerance", () => {
  const input = { ...sample, length: 42 };
  const check = { row: 50, width: 20 };
  assert.deepEqual(m.compareCheckpoint(input, check, 56, 20), { within: false, validRows: true, validWidth: true });
  assert.equal(m.compareCheckpoint(input, check, 999, 20).validRows, false);
});

test("first checkpoint precedes other checks; revision preserves rows already worked", () => {
  const p = m.calculate(sample);
  const [first, halfway, last] = m.checkpoints(p);
  assert.ok(first.row < halfway.row && halfway.row < last.row);
  const changed = m.recalculate(p, sample, first.row, 26, 6);
  assert.equal(m.stitchesAt(changed, first.row), m.stitchesAt(p, first.row));
  assert.equal(changed.totalRows, 45);
  assert.equal((changed.finish - sample.extra) % sample.multiple, 0);
  assert.equal(changed.steps.at(-1).stitches, changed.finish);
  assert.throws(() => m.recalculate(p, sample, m.maxCheckpointRows(sample) + 1, 26, 6), /remaining plan/);
});

test("a sleeve that is still short at the last planned row can be extended", () => {
  const p = m.calculate(sample);
  const changed = m.recalculate(p, sample, p.totalRows, p.finish / (2 * p.stRate), sample.length - 1);
  assert.ok(changed.totalRows > p.totalRows);
  assert.deepEqual(changed.steps, p.steps);
  assert.equal(changed.finish, p.finish);
  assert.equal(m.checkpoints(changed).at(-1).row, changed.totalRows);
});

test("a short sleeve with more rows than planned can still be extended", () => {
  const input = { ...sample, length: 42 };
  const plan = m.calculate(input);
  assert.equal(plan.totalRows, 50);
  const revised = m.recalculate(plan, input, 56, plan.finish / (2 * plan.stRate), 40);
  assert.equal(revised.revisedAt, 56);
  assert.equal(revised.totalRows, 59);
  assert.deepEqual(revised.steps, plan.steps);
});

test("short sleeves choose repeat-compatible ends that fit the shaping rows", () => {
  const p = m.calculate({ ...sample, length: 4 });
  assert.equal(p.rowLimited, true);
  assert.equal(p.start, 92);
  assert.equal(p.finish, 98);
  assert.ok(p.steps.every(step => step.row > 1 && step.row <= p.totalRows));
});

test("revising late uses the closest valid endpoint reachable from the stitches worked", () => {
  const p = m.calculate(sample);
  const row = p.totalRows - 1;
  const revised = m.recalculate(p, sample, row, 27, 44.2);
  assert.equal(revised.rowLimited, true);
  assert.equal(revised.finish, 104);
  assert.deepEqual(revised.steps, p.steps);
});

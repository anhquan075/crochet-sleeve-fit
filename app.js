const FORM_ENDPOINT = "nguyenlequan02@gmail.com";

const math = window.SleeveMath;
const $ = selector => document.querySelector(selector);
const planner = $("#planner-form");
const report = $("#checkpoint-form");
const offerDialog = $("#full-plan-dialog");
const offerSignup = $("#full-plan-signup");
const offerRetry = $("#full-plan-retry");
const params = new URLSearchParams(location.search);
const source = (params.get("src") || "direct").slice(0, 80);
const queueKey = "sleeve-fit:queue";
const lastKey = "sleeve-fit:last";
const projectKey = id => "sleeve-fit:project:" + id;
const memory = new Map();
let persistent = true;
let sending;
let current;
let offerAttempt;

function read(key, fallback) {
  if (memory.has(key)) return memory.get(key);
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    memory.delete(key);
  } catch {
    memory.set(key, value);
    persistent = false;
  }
}

function message(selector, value) {
  const element = $(selector);
  element.textContent = value;
  element.hidden = !value;
}

function announce(value) {
  $("#page-status").textContent = value;
}

function format(number, decimals = 1) {
  return new Intl.NumberFormat("en", { maximumFractionDigits: decimals }).format(number);
}

function signed(number) {
  return (number > 0 ? "+" : "") + format(number);
}

function dimension(number, unit) {
  const other = unit === "cm" ? "in" : "cm";
  return format(number) + " " + unit + " / " + format(number * math.units[unit].cm / math.units[other].cm) + " " + other;
}

function controls(convert = false) {
  const e = planner.elements;
  const unit = e.unit.value;
  const previous = planner.dataset.unit || unit;
  if (convert && unit !== previous) {
    const factor = math.units[previous].cm / math.units[unit].cm;
    for (const name of ["arm", "cuff", "length", "armEase", "cuffEase"]) {
      const field = e.namedItem(name);
      if (field.value !== "") field.value = Number((field.valueAsNumber * factor).toFixed(3));
    }
    const gaugeFactor = math.units[unit].swatch / (math.units[previous].swatch * factor);
    for (const name of ["gaugeSt", "gaugeRows"]) {
      if (e[name].value !== "") e[name].value = Number((e[name].valueAsNumber * gaugeFactor).toFixed(3));
    }
  }
  planner.dataset.unit = unit;
  for (const element of planner.querySelectorAll("[data-unit]")) element.textContent = unit;
  for (const element of planner.querySelectorAll("[data-swatch]")) element.textContent = math.units[unit].swatch + " " + unit;
  const flat = e.construction.value === "flat";
  $("#seam-field").hidden = !flat;
  e.seam.disabled = !flat;
  e.seam.required = flat;
  const depth = e.armMode.value === "depth";
  $("#arm-label").textContent = depth ? "Garment armhole depth" : "Upper arm at armhole";
  $("#arm-hint").textContent = depth
    ? "Lay the body of the sweater flat and measure from shoulder edge to underarm. We double the depth for the full opening."
    : "Measure around your arm where the sleeve opening will sit.";
  $("#scope-warning").hidden = e.structure.value === "simple";
}

function dimensions(form) {
  const e = form.elements;
  const input = Object.fromEntries(["unit", "stitch", "direction", "construction", "structure", "armMode"].map(key => [key, e[key].value]));
  for (const key of ["gaugeSt", "gaugeRows", "cuff", "length", "armEase", "cuffEase", "multiple", "extra"]) input[key] = e.namedItem(key).valueAsNumber;
  input.armMeasurement = e.arm.valueAsNumber;
  input.arm = input.armMeasurement * (input.armMode === "depth" ? 2 : 1);
  input.seam = input.construction === "flat" ? e.seam.valueAsNumber : 0;
  return input;
}

function savedForm(input) {
  const e = planner.elements;
  for (const key of ["unit", "stitch", "direction", "construction", "structure", "armMode", "gaugeSt", "gaugeRows",
    "cuff", "length", "armEase", "cuffEase", "multiple", "extra"]) e.namedItem(key).value = input[key];
  e.arm.value = input.armMeasurement;
  if (input.construction === "flat") e.seam.value = input.seam;
  controls();
}

function rowSchedule(plan, unitName) {
  let startRow = 1;
  let stitches = plan.start;
  const lines = [];
  const plain = last => {
    if (last >= startRow) {
      const span = last === startRow ? unitName + " " + last : unitName + "s " + startRow + "–" + last;
      lines.push("<li><strong>" + span + ":</strong> " + stitches + " sts, work even</li>");
    }
  };
  for (const step of plan.steps) {
    plain(step.row - 1);
    const operation = step.delta > 0 ? "increase" : "decrease";
    lines.push("<li><strong>" + unitName + " " + step.row + ":</strong> " + operation + " 2 → " + step.stitches + " sts</li>");
    stitches = step.stitches;
    startRow = step.row + 1;
  }
  plain(plan.totalRows);
  return lines.join("");
}

function fitTargets(plan) {
  return math.checkpoints(plan).map(check => ({
    ...check,
    width: (math.stitchesAt(plan, check.row) - plan.seam) / (2 * plan.stRate),
  }));
}

function fitTable(title, target, raw, chosen, plan, input, alreadyWorked) {
  const { lower, upper } = math.repeatOptions(raw, input.multiple, input.extra);
  const { unit } = input;
  const choices = [["Nearest lower", lower], ["Nearest upper", upper],
    [alreadyWorked ? "Worked opening (estimate)" : "Plan uses", chosen]];
  const rows = choices.map(([label, count]) => {
    if (count === null) return "<tr><th scope='row'>" + label + "</th><td colspan='3'>No positive count at or below target</td></tr>";
    const width = count / plan.stRate;
    return "<tr><th scope='row'>" + label + "</th><td>" + count + "</td><td>" +
      dimension(width, unit) + "</td><td>" + signed(width - target) + " " + unit + "</td></tr>";
  }).join("");
  return "<table><caption>" + title + " · target " + format(target) + " " + unit + " (" + format(raw, 2) +
    " raw sts)</caption><thead><tr><th scope='col'>Choice</th><th scope='col'>Sts</th><th scope='col'>Around</th>" +
    "<th scope='col'>vs. target</th></tr></thead><tbody>" + rows + "</tbody></table>";
}

function gaugeScenarios(plan, input, cuff, arm) {
  const { unit } = input;
  const { cm, swatch } = math.units[unit];
  const stError = 0.5 * cm / 10;
  const rowError = cm / 10;
  const workedRows = plan.totalRows - (plan.revisedAt || 0);
  const workedLength = plan.workedLength || 0;
  const rows = [-1, 1].map(sign => {
    const actualSt = plan.stRate + sign * stError;
    const actualRows = plan.rowRate + sign * rowError;
    const diff = (count, gauge) => signed(count / gauge - count / plan.stRate) + " " + unit;
    return "<tr><th scope='row'>" + (sign < 0 ? "Looser" : "Tighter") +
      "</th><td>" + format(actualSt * swatch, 2) + " sts · " + format(actualRows * swatch, 2) + " rows</td><td>" +
      diff(cuff, actualSt) + "</td><td>" + diff(arm, actualSt) + "</td><td>" +
      signed(workedLength + workedRows / actualRows - (workedLength + workedRows / plan.rowRate)) + " " + unit + "</td></tr>";
  }).join("");
  return "<p>One sensitivity check: ±0.5 stitch and ±1 row per 10 cm, keeping the same counts. Changes are relative to the plan estimates.</p>" +
    "<table><thead><tr><th scope='col'>If gauge is</th><th scope='col'>Per " + swatch + " " + unit +
    "</th><th scope='col'>Cuff</th><th scope='col'>Armhole</th><th scope='col'>Length</th></tr></thead><tbody>" + rows + "</tbody></table>";
}

function renderResult(focus = false) {
  const { id, input, plan, checks } = current;
  const { unit, direction } = input;
  const bottom = direction === "bottom";
  const cuff = (bottom ? plan.start : plan.finish) - plan.seam;
  const arm = (bottom ? plan.finish : plan.start) - plan.seam;
  const rowName = input.construction === "flat" ? "Row" : "Round";
  const expectedLength = (plan.workedLength || 0) + (plan.totalRows - (plan.revisedAt || 0)) / plan.rowRate;
  const warnings = [];
  if (plan.rowLimited) warnings.push("There aren’t enough rows to reach the closest stitch counts. The plan uses a repeat-compatible fit with fewer shaping rows; see the opening differences below.");
  if (Math.abs(cuff / plan.stRate - plan.cuffTarget) * math.units[unit].cm > 2 ||
      Math.abs(arm / plan.stRate - plan.armTarget) * math.units[unit].cm > 2) warnings.push("The selected stitch count changes at least one opening by more than 2 cm (0.79 in). Check ease and repeat options before starting.");
  if (input.cuffEase < 0 || input.armEase < 0) warnings.push("Negative ease makes the opening smaller than the measurement you entered. Check stretch and whether your hand can pass through.");
  if (plan.dense) warnings.push("Some shaping is more frequent than every other row. Compare it to your pattern and try on early.");
  if (plan.armTarget < plan.cuffTarget) warnings.push("The armhole is narrower than the cuff. Make sure your measurements and ease are intentional.");
  const checkpointDescriptions = [
    bottom ? "After the cuff and about 5 cm of sleeve, or after the second shaping row if earlier."
      : "About 5 cm from the armhole, or after the second shaping row if earlier.",
    "Halfway through. Check movement and whether the taper feels right.",
    bottom ? "Before attaching to the armhole. Compare the opening to the garment."
      : "Before adding or finishing the cuff. Check the opening and overall length.",
  ];
  $("#result-meta").textContent = "Project " + id + " · " + (bottom ? "Bottom-up" : "Top-down") + " · " +
    (input.construction === "flat" ? "Worked flat" : "Worked in the round") + " · " + input.stitch.toUpperCase() + " (US terms)";
  const metrics = [
    [plan.start + " sts", bottom ? "Start at cuff" : "Start at armhole"],
    [plan.finish + " sts", bottom ? "Finish at armhole" : "Finish at cuff"],
    [plan.totalRows + " " + rowName.toLowerCase() + "s", dimension(expectedLength, unit) + " sleeve length"],
  ];
  const instruction = input.construction === "flat"
    ? "Place one increase or decrease near each edge, inside any seam allowance."
    : "Place one increase or decrease at each of two markers opposite one another; keep the join separate.";
  const widthTolerance = unit === "cm" ? "1 cm" : "0.39 in";
  const title = ["First fit", "Halfway", "Final opening"];
  $("#plan-body").innerHTML =
    "<div class='metrics'>" + metrics.map(([value, label]) => "<div class='metric'><strong>" + value + "</strong>" + label + "</div>").join("") + "</div>" +
    (warnings.length ? "<div class='notice'>" + warnings.map(line => "<div>" + line + "</div>").join("") + "</div>" : "") +
    (plan.revisedAt ? "<p class='notice'>Revised after " + rowName.toLowerCase() + " " + plan.revisedAt + ". Keep the fabric you’ve already worked. The starting opening still has the same stitch count. Its width below is an estimate from the checkpoint gauge, not a new measurement of that opening.</p>" : "") +
    "<div class='result-block'><h3>Stitch counts &amp; finished fit</h3><p>Widths are full circumferences. The plan picks two repeat-compatible ends that can be joined by two-stitch shaping, so it may not use the nearest count at both ends. " +
    (plan.seam ? "The schedule adds " + plan.seam + " seam stitches to every row; these tables exclude them. " : "") +
    "The repeat is not guaranteed inside shaping.</p><div class='tables'>" +
    fitTable("Cuff", plan.cuffTarget, plan.cuffTarget * plan.stRate, cuff, plan, input, plan.revisedAt && bottom) +
    fitTable("Armhole", plan.armTarget, plan.armTarget * plan.stRate, arm, plan, input, plan.revisedAt && !bottom) + "</div></div>" +
    "<div class='result-block'><h3>How gauge changes the fit</h3>" + gaugeScenarios(plan, input, cuff, arm) + "</div>" +
    "<div class='result-block'><h3>Your row-by-row schedule</h3><p>Work the first listed row at the starting count. Foundation chains, turning chains and cuff-band rows are not part of this count. " + instruction +
    "</p><p><strong>" + plan.steps.length + " shaping " + rowName.toLowerCase() + (plan.steps.length === 1 ? "" : "s") +
    "</strong>. Work even on the rows marked below.</p><ol class='schedule'>" + rowSchedule(plan, rowName) + "</ol></div>" +
    "<div class='result-block'><h3>Three fitting checkpoints</h3><p>Lay the sleeve flat without stretching. If worked flat, fold edge to edge and exclude the seam stitches. Compare within ±" + widthTolerance +
    " and ±2 rows. If it is off, re-swatch, try a different hook and check again, or recalculate the remaining plan with your measured gauge.</p><ol class='checkpoints'>" +
    checks.map(({ number, row, width }) => "<li><h4>" + number + " · " + title[number - 1] + "</h4><p>" +
      checkpointDescriptions[number - 1] + "</p><p><strong>" + rowName + " " + row + " · " + format(width) +
      " " + unit + " flat</strong></p></li>").join("") + "</ol></div>";

  $("#result").hidden = false;
  window.SleevePatternUI.showPlan(current);
  const select = report.elements.checkpoint;
  select.replaceChildren(...checks.map(({ number, row }) => new Option(number + " · " + title[number - 1] + " (" + rowName.toLowerCase() + " " + row + ")", number)));
  for (const element of report.querySelectorAll("[data-unit]")) element.textContent = unit;
  const next = checks.find(check => !current.reported.includes(check.number)) || checks[2];
  select.value = next.number;
  compareFit();
  if (focus) {
    $("#result-title").focus({ preventScroll: true });
    $("#result").scrollIntoView();
  }
}

function withLock(key, run) {
  return navigator.locks ? navigator.locks.request(key, run) : run();
}

function updateQueue(update) {
  return withLock(queueKey + ":update", () => write(queueKey, update(read(queueKey, []))));
}

async function queueEvent(project, type, fields) {
  const timestamp = new Date().toISOString();
  const event = {
    event_id: crypto.randomUUID(), event: type, project_id: project.id, source: project.source, timestamp,
    _subject: "Sleeve Fit Lab: " + type + " (" + project.id + ")",
    _template: "table", _captcha: "false", ...fields,
  };
  await updateQueue(queue => [...queue, event]);
  void flush();
  return event.event_id;
}

async function sendQueuedEvents() {
  for (;;) {
    const [event] = read(queueKey, []);
    if (!event) return;
    const response = await fetch("https://formsubmit.co/ajax/" + FORM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(12000),
    });
    const result = await response.json();
    if (!response.ok || ![true, "true"].includes(result.success)) throw new Error("Submission not accepted");
    await updateQueue(queue => queue.filter(item => item.event_id !== event.event_id));
  }
}

function flush() {
  if (sending || !read(queueKey, []).length) return sending;
  sending = sendQueue().finally(() => { sending = undefined; });
  return sending;
}

async function sendQueue() {
  $("#retry").hidden = true;
  message("#delivery-text", "Sending test data…");
  $("#delivery").hidden = false;
  try {
    await withLock(queueKey + ":send", sendQueuedEvents);
    message("#delivery-text", "Test data sent. Thank you!");
  } catch {
    message("#delivery-text", persistent
      ? "Couldn’t send test data. Your plan is available; the submission is saved in this browser to retry."
      : "Couldn’t send test data. Your plan is available, but this browser prevents saving submissions. Retry before closing the page.");
    $("#retry").hidden = false;
  }
}

function save() {
  write(projectKey(current.id), current);
  write(lastKey, current.id);
}

planner.addEventListener("clear-pattern-comparison", () => {
  if (!current) return;
  const key = projectKey(current.id);
  delete current.patternReference;
  void withLock(key, () => {
    const saved = read(key, null);
    if (!saved || !Object.hasOwn(saved, "patternReference")) return;
    const { patternReference, ...project } = saved;
    write(key, project);
  });
});

function fullPlanEvent(project, type, fields = {}) {
  const { input, plan } = project;
  return queueEvent(project, type, {
    ...input, start_stitches: plan.start, finish_stitches: plan.finish, total_rows: plan.totalRows,
    offered_price_usd: 7, ...fields,
  });
}

$("#full-plan").addEventListener("click", () => {
  if (!current || offerDialog.open) return;
  offerAttempt = {};
  offerSignup.reset();
  offerSignup.hidden = false;
  offerRetry.hidden = true;
  message("#full-plan-status", "");
  offerDialog.showModal();
  void fullPlanEvent(current, "full_plan_interest");
});

async function showWaitlistOutcome(attempt) {
  offerRetry.hidden = true;
  message("#full-plan-status", "Sending your request…");
  await flush();
  if (attempt !== offerAttempt || !offerDialog.open) return;
  const queued = read(queueKey, []).some(event => event.event_id === attempt.eventId);
  const notSaved = queued && memory.has(queueKey);
  message("#full-plan-status", !queued ? "Your request was sent."
    : notSaved ? "Your request wasn’t sent or saved. Retry before closing this page."
      : "Your request was saved in this browser to retry.");
  offerRetry.hidden = !notSaved;
  $("#full-plan-status").focus();
}

offerSignup.addEventListener("submit", async event => {
  event.preventDefault();
  if (!current || offerSignup.hidden) return;
  const { email, consent } = offerSignup.elements;
  const attempt = offerAttempt;
  offerSignup.hidden = true;
  attempt.eventId = await fullPlanEvent(current, "full_plan_waitlist", { email: email.value, launch_email_consent: consent.checked });
  if (attempt === offerAttempt && offerDialog.open) await showWaitlistOutcome(attempt);
});

offerRetry.addEventListener("click", () => showWaitlistOutcome(offerAttempt));

function compareFit() {
  const check = current.checks.find(({ number }) => number === Number(report.elements.checkpoint.value));
  const rows = report.elements.rows.valueAsNumber;
  const width = report.elements.width.valueAsNumber;
  const { unit } = current.input;
  const expectedWidth = check.width;
  const { within, validRows, validWidth } = math.compareCheckpoint(current.input, check, rows, width);
  const valid = validRows && validWidth;
  $("#fit-comparison").textContent = valid
    ? (within ? "Within tolerance." : "Outside tolerance.") + " Compared with " + check.row + " rows and " +
      format(expectedWidth) + " " + unit + " flat: " + signed(rows - check.row) + " rows, " + signed(width - expectedWidth) + " " + unit + "."
    : "Expected: " + check.row + " rows and " + format(expectedWidth) + " " + unit + " flat.";
  const error = !validRows ? "Check the rows worked: enter 1 to " + math.maxCheckpointRows(current.input) + " rows for this plan."
    : !validWidth ? "Check the flat width and the plan units. This width is outside the plausible range for this checkpoint." : "";
  return { check, rows, width, expectedWidth, within, error };
}

planner.addEventListener("change", event => {
  if (event.target === planner.elements.armMode) {
    const { armMode, armEase, unit } = planner.elements;
    armEase.value = armMode.value === "depth" ? 0 : Number((4 / math.units[unit.value].cm).toFixed(3));
  }
  controls(true);
});
planner.addEventListener("invalid", event => {
  const settings = event.target.closest("details");
  if (settings) settings.open = true;
}, true);
planner.addEventListener("submit", event => {
  event.preventDefault();
  message("#plan-error", "");
  const input = dimensions(planner);
  const e = planner.elements;
  if (input.structure !== "simple") {
    message("#plan-error", "Choose a simple sleeve structure to continue; complex shaping repeats and colorwork charts are out of scope.");
    return;
  }
  if (!e.country.value.trim()) {
    message("#plan-error", "Enter your country or territory.");
    e.country.focus();
    return;
  }
  let plan;
  try {
    plan = math.calculate(input);
  } catch (error) {
    message("#plan-error", error.message);
    return;
  }
  const id = crypto.randomUUID().slice(0, 8);
  current = { id, input, plan, source, checks: fitTargets(plan), reported: [],
    patternReference: window.SleevePatternUI.reference() };
  report.reset();
  save();
  history.replaceState(null, "", planLink());
  renderResult(true);
  queueEvent(current, "signup+plan", {
    email: e.email.value, adult_18_plus: e.adult.checked, consent: e.consent.checked, country: e.country.value.trim(),
    project_stage: e.stage.value, blocked_swatch: e.swatch.value, rows_ripped_last_time: e.ripped.value,
    ...input, start_stitches: plan.start, finish_stitches: plan.finish, total_rows: plan.totalRows,
    cuff_circumference: ((input.direction === "bottom" ? plan.start : plan.finish) - plan.seam) / plan.stRate,
    arm_circumference: ((input.direction === "bottom" ? plan.finish : plan.start) - plan.seam) / plan.stRate,
    shaping_rows: plan.steps.length, planned_sleeve_length: plan.totalRows / plan.rowRate,
    checkpoint_1_row: current.checks[0].row, checkpoint_1_flat_width: current.checks[0].width,
  });
});

report.addEventListener("input", compareFit);
report.addEventListener("submit", event => {
  event.preventDefault();
  message("#report-error", "");
  const { check, rows, width, expectedWidth, within, error } = compareFit();
  if (error) {
    message("#report-error", error);
    return;
  }
  const e = report.elements;
  queueEvent(current, "checkpoint", {
    checkpoint: check.number, rows_worked: rows, flat_width: width, unit: current.input.unit,
    worked_length: e.workedLength.value, expected_rows: check.row, expected_flat_width: expectedWidth,
    within_tolerance: within ? "yes" : "no", use_over_current_method: e.prefer.value, note: e.note.value.trim(),
  });
  if (!current.reported.includes(check.number)) current.reported.push(check.number);
  save();
  announce("Checkpoint " + check.number + " recorded. See submission status below the report.");
});

$("#recalculate").addEventListener("click", () => {
  const e = report.elements;
  message("#report-error", "");
  if (!e.rows.reportValidity() || !e.width.reportValidity() || !e.workedLength.reportValidity()) return;
  const { rows, width, error } = compareFit();
  if (error) {
    message("#report-error", error);
    return;
  }
  if (!e.workedLength.value) {
    message("#report-error", "Enter the length worked so we can measure your real row gauge.");
    e.workedLength.focus();
    return;
  }
  const { input, checks } = current;
  try {
    const row = rows;
    const plan = math.recalculate(current.plan, input, row, width, e.workedLength.valueAsNumber);
    const revised = fitTargets(plan);
    if (checks[2].row !== revised[2].row) current.reported = current.reported.filter(number => number !== 3);
    current.checks = checks.map((check, i) => check.number === 3 ? revised[i]
      : check.row <= row || current.reported.includes(check.number) ? check : {
      ...revised[i],
      row: Math.max(row + 1, revised[i].row),
      width: (math.stitchesAt(plan, Math.max(row + 1, revised[i].row)) - plan.seam) / (2 * plan.stRate),
    });
    current.plan = plan;
    save();
    report.reset();
    renderResult(true);
  } catch (error) {
    message("#report-error", error.message);
  }
});

function planLink() {
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("project", current.id);
  if (current.source !== "direct") url.searchParams.set("src", current.source);
  url.hash = "";
  return url.toString();
}

$("#copy-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(planLink());
    $("#copy-link").textContent = "Plan link copied";
    announce("Plan link copied. It opens in this browser only.");
  } catch {
    window.prompt("Copy this plan link (this browser only):", planLink());
  }
});
$("#print-plan").addEventListener("click", () => window.print());
$("#retry").addEventListener("click", flush);
window.addEventListener("online", flush);

const requested = params.get("project");
const saved = requested || read(lastKey, null);
if (saved && /^[0-9a-f]{8}$/.test(saved)) current = read(projectKey(saved), null);
if (current) {
  savedForm(current.input);
  window.SleevePatternUI.restoreReference(current.patternReference);
  renderResult(Boolean(requested));
} else {
  controls();
  if (requested) message("#plan-error", "This plan isn’t saved in this browser. Open your link in the browser that made it, or start a new plan.");
}
void flush();

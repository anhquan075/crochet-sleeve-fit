(() => {
  const palette = new URLSearchParams(window.location.search).get("palette");
  if (["a", "b", "c"].includes(palette)) document.documentElement.dataset.palette = palette;

  const math = window.SleeveMath;
  const byId = id => document.getElementById(id);
  const inputs = ["gauge", "arm", "cuff"].map(key => byId("demo-" + key));
  const values = () => inputs.map(input => input.valueAsNumber);
  let sliderMoved = false;

  function draw(plan, checkpoints) {
    const left = 14, right = 306, center = 56;
    const halfWidth = stitches => (stitches / plan.stRate) * 0.85;
    const cuff = halfWidth(plan.start), arm = halfWidth(plan.finish);
    byId("demo-outline").setAttribute("d",
      `M${left} ${center - cuff} ${right} ${center - arm} V${center + arm} L${left} ${center + cuff}Z`);
    const marks = checkpoints.map(({ row }) => {
      const progress = row / plan.totalRows;
      const x = left + (right - left) * progress;
      const width = cuff + (arm - cuff) * progress;
      return `M${x} ${center - width}v${2 * width}`;
    });
    byId("demo-check-lines").setAttribute("d", marks.join(" "));
  }

  function update() {
    const [gaugeSt, arm, cuff] = values();
    inputs.forEach((input, index) => {
      byId(input.id + "-value").textContent = input.value;
      input.setAttribute("aria-valuetext", input.value + (index === 0 ? " stitches per 10 centimeters" : " centimeters"));
    });
    const plan = math.calculate({ unit: "cm", gaugeSt, gaugeRows: 12, arm, cuff,
      armEase: 0, cuffEase: 0, length: 42, multiple: 1, extra: 0, seam: 0,
      stitch: "dc", construction: "round", direction: "bottom" });
    const gap = plan.steps.length > 1
      ? Math.round((plan.steps.at(-1).row - plan.steps[0].row) / (plan.steps.length - 1))
      : 0;
    const shaping = plan.finish > plan.start ? "+2" : "−2";
    const pace = gap ? `${shaping} sts every ~${gap} rounds`
      : plan.steps.length ? `${shaping} sts on round ${plan.steps[0].row}` : "No shaping";
    byId("demo-start").textContent = plan.start + " sts";
    byId("demo-end").textContent = plan.finish + " sts";
    byId("demo-rounds").textContent = `${plan.totalRows} rounds · ${pace}`;
    const checkpoints = math.checkpoints(plan);
    draw(plan, checkpoints);
    const counts = byId("story-counts");
    counts.replaceChildren();
    for (let round = 1; round <= Math.min(5, plan.totalRows); round++) {
      const row = counts.insertRow();
      row.insertCell().textContent = String(round).padStart(2, "0");
      row.insertCell().textContent = math.stitchesAt(plan, round);
    }
    checkpoints.forEach(({ number, row }) => {
      byId("story-fit-" + number).textContent = "Round " + row;
      const x = 43 + (477 - 43) * row / plan.totalRows;
      byId("story-pin-" + number).setAttribute("transform", `translate(${x} 0)`);
    });
  }

  inputs.forEach(input => input.addEventListener("input", () => {
    sliderMoved = true;
    update();
  }));

  function prefill(fields) {
    const [gauge, arm, cuff] = values();
    const unit = math.units[fields.unit.value];
    if (fields.armMode.value !== "circumference") {
      fields.armMode.value = "circumference";
      fields.armMode.dispatchEvent(new Event("change", { bubbles: true }));
    }
    fields.gaugeSt.value = Number((gauge * unit.swatch * unit.cm / 10).toFixed(3));
    fields.arm.value = Number((arm / unit.cm).toFixed(3));
    fields.cuff.value = Number((cuff / unit.cm).toFixed(3));
  }

  byId("demo-transfer").addEventListener("click", event => {
    event.preventDefault();
    const fields = byId("planner-form").elements;
    if (sliderMoved) prefill(fields);
    byId("planner").scrollIntoView();
    fields.gaugeSt.focus({ preventScroll: true });
  });
  update();
})();

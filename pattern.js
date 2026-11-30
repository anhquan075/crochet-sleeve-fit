(function (root) {
  "use strict";

  const bounds = {
    gaugeSt: [2, 100], gaugeRows: [2, 100], cuffSts: [1, 1500, true],
    armSts: [1, 1500, true], cuff: [0.1, 150], arm: [0.1, 150], length: [0.1, 150],
    rounds: [1, 1500, true], multiple: [1, 100, true], extra: [0, 50, true],
  };
  const units = { cm: { swatch: 10, cm: 1 }, in: { swatch: 4, cm: 2.54 } };
  const number = "((?:\\d+\\s*)?[¼½¾]|\\d+(?:[.,]\\d+)?)";
  const unit = "(cm\\b|in(?:ch(?:es)?)?\\b|[\"”″])";
  const fractions = { "¼": 0.25, "½": 0.5, "¾": 0.75 };
  const separator = "(?:[-–—]|\\bto\\b)";
  const count = "(\\d+(?:\\s*" + separator + "\\s*\\d+)?)(?!\\d|[.,]\\d)";
  const rowUnit = "(rows?|rnds?|rounds?)";
  const stitchUnit = "(?:sts?|stitches)\\b";
  const size = number + "\\s*" + unit;
  const span = number + "(?:\\s*" + unit + ")?\\s*" + separator + "\\s*" + size;
  const fieldLabel = "(cuff|wrist|upper[ -]arm|armhole|(?:sleeve )?length)";
  const qualifier = "(circumference|(?:flat\\s+)?width|measures|around)";
  const asUnit = label => label.toLowerCase() === "cm" ? "cm" : "in";
  const readCount = text => /^\d+$/.test(text) ? Number(text) : null;
  const value = text => Object.hasOwn(fractions, text.at(-1))
    ? Number(text.slice(0, -1).trim()) + fractions[text.at(-1)]
    : Number(text.replace(",", "."));

  function validate(candidate) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return {};
    const out = {};
    if (typeof candidate.unit === "string" && Object.hasOwn(units, candidate.unit)) out.unit = candidate.unit;
    if (["round", "flat"].includes(candidate.construction)) out.construction = candidate.construction;
    for (const [key, [min, max, integer]] of Object.entries(bounds)) {
      const value = candidate[key];
      if (typeof value === "number" && value >= min && value <= max && (!integer || Number.isInteger(value))) {
        if (["gaugeSt", "gaugeRows", "cuff", "arm", "length"].includes(key) && !out.unit) continue;
        out[key] = value;
      }
    }
    return out.construction || Object.keys(bounds).some(key => Object.hasOwn(out, key)) ? out : {};
  }

  function parseJSON(answer) {
    const clean = answer.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    try { return JSON.parse(clean); } catch { return null; }
  }

  function splitClauses(source) {
    const nextField = fieldLabel + "\\s*(?:" + qualifier + "\\s*)?:";
    const repeatLabel = "(?:stitch\\s+)?(?:repeat|multiple)\\s*(?:of\\b|[:=])";
    const boundaries = new RegExp("[()]|[;\\n]|\\.\\s+(?=[a-z])|[, \\t]+(?=" + nextField + "|" + repeatLabel + ")", "gi");
    const clauses = [];
    let depth = 0;
    let start = 0;
    for (const match of source.matchAll(boundaries)) {
      if (match[0] === "(") depth++;
      else if (match[0] === ")") depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        clauses.push(source.slice(start, match.index));
        start = match.index + match[0].length;
      }
    }
    clauses.push(source.slice(start));
    return clauses;
  }

  function patternLines(text) {
    const source = text.replace(/[^¼½¾″]+/g, part => part.normalize("NFKC"))
      .replace(/\r?\n[ \t]*(?=\(\+\s*\d+\s*\))/g, " ");
    return splitClauses(source).flatMap(line => {
      if (/^\s*(?:(?:sleeve|cuff)\s+)?(?:ribbing|cuff band|edging)\b/i.test(line)) return [];
      const cleaned = line.replace(/\([^()]*\)/g, part =>
        /\b(?:ribbing|cuff band|edging|body|fits?|wrist|(?:upper[ -])?arm)\b/i
          .test(part.replace(/\baround the (?:wrist|(?:upper[ -])?arm)\b/gi, "")) ? " " : part)
        .split(/\b(?:to fit|fits?|worked for|(?:including|excluding)\b[^()]*\b(?:ribbing|cuff band|edging))\b/i)[0]
        .replace(/\baround the (?:wrist|(?:upper[ -])?arm)\b/gi, "around");
      return cleaned.trim() || [];
    });
  }

  function add(candidates, key, item) {
    (candidates[key] ??= []).push(item);
  }

  function sleeveConstruction(clause) {
    const start = clause.match(/^(?:(?:sleeve\s+)?construction\s*[:=]\s*|(?:(?:the\s+)?sleeve\s+(?:body\s+)?(?:is\s+)?)?(?:work(?:ed)?|crochet(?:ed)?|continue)(?:\s+(?:the\s+)?sleeve(?:\s+body)?)?\s+)(flat|(?:in the )?round)\b/i);
    if (!start) return;
    const tail = clause.slice(start[0].length);
    const partOnly = /^\s+(?:for|on)\s+(?:the\s+)?(?:cuff|ribbing|band|edging)\b/i.test(tail);
    if (!partOnly) return /^flat$/i.test(start[1]) ? "flat" : "round";
    const next = tail.match(/\bthen\s+(?:join\s+and\s+)?(.+)$/i);
    if (next) return sleeveConstruction(next[1]);
  }

  function collectField(clause, candidates, measurements) {
    const labelled = clause.match(new RegExp(
      "^(?:finished\\s+)?" + fieldLabel + "\\s*(?:" + qualifier + "\\s*)?[:=–-]?\\s*(?=[(\\d¼½¾])", "i"));
    if (!labelled) return;
    const label = labelled[1].toLowerCase();
    const key = /length/.test(label) ? "length" : /cuff|wrist/.test(label) ? "cuff" : "arm";
    const descriptor = labelled[2]?.toLowerCase() || "";
    const line = clause.slice(labelled[0].length)
      .replace(/\([^()]*\b(?:repeat|multiple)\s*(?:of\b|[:=])[^()]*\)/gi, " ")
      .split(/\b(?:wrist|(?:upper[ -])?arm|body)\b/i)[0];
    for (const match of line.matchAll(new RegExp("(?<![\\d.,])(?:" + span + "|" + size + ")", "gi"))) {
      const after = line.slice(match.index + match[0].length);
      const leading = /^[\s(]*$/.test(line.slice(0, match.index));
      const explicitlyAround = /^(?:\s+in)?\s*(?:circumference|around)\b/i.test(after);
      const explicitLabel = leading && /^(?:circumference|around)$/.test(descriptor);
      const isNotCircumference = /^[\s(]*(?:laid[ -]+flat|flat|across|width|diameter|deep|depth|long)\b/i.test(after);
      if (key !== "length" && (isNotCircumference || (/width$/.test(descriptor) && !explicitlyAround))) continue;
      add(measurements, key, {
        priority: explicitLabel ? 2 : explicitlyAround && /width$/.test(descriptor) ? 1 : 0,
        measurement: match[3] ? null : { value: value(match[5]), unit: asUnit(match[6]) },
      });
    }
    const unitPattern = key === "length" ? rowUnit + "\\b" : stitchUnit;
    for (const match of line.matchAll(new RegExp("(?<![\\d.,])" + count + "\\s*" + unitPattern, "gi"))) {
      add(candidates, key === "length" ? "rounds" : key + "Sts", readCount(match[1]));
    }
  }

  function equivalentMeasurements(first, second) {
    if (first.unit === second.unit) return first.value === second.value;
    const a = first.value * units[first.unit].cm;
    const b = second.value * units[second.unit].cm;
    return Math.abs(a - b) <= 0.05 * Math.min(a, b);
  }

  function extract(text, ranges = []) {
    const out = {};
    const lines = patternLines(text);
    const source = lines.join("\n");
    const gauge = source.match(new RegExp(
      "\\bgauge\\s*[:–-]?\\s*" + number + "\\s*(?:sts?\\.?|stitches)\\s*(?:(?:and|[x×,])\\s*" +
      number + "\\s*(?:rows?|rounds?|rnds?)\\s*)?(?:per|over|across|=|/)\\s*" + number + "\\s*" + unit, "i"));
    if (gauge && value(gauge[3]) > 0) {
      out.unit = asUnit(gauge[4]);
      const factor = units[out.unit].swatch / value(gauge[3]);
      out.gaugeSt = Number((value(gauge[1]) * factor).toFixed(3));
      if (gauge[2]) out.gaugeRows = Number((value(gauge[2]) * factor).toFixed(3));
    }
    const candidates = {};
    const measurements = {};
    for (const clause of lines) {
      collectField(clause, candidates, measurements);
      for (const [, , rows] of clause.matchAll(new RegExp("\\btotal\\s+" + rowUnit + "\\s*[:=–-]?\\s*" + count, "gi"))) {
        add(candidates, "rounds", readCount(rows));
      }
      for (const [, rows] of clause.matchAll(new RegExp("(?<![\\d.,])" + count + "\\s*" + rowUnit + "\\s+(?:total|in all)\\b", "gi"))) {
        add(candidates, "rounds", readCount(rows));
      }
      const construction = sleeveConstruction(clause);
      if (construction) add(candidates, "construction", construction);
    }
    for (const [key, options] of Object.entries(measurements)) {
      const priority = options.reduce((best, item) => Math.max(best, item.priority), 0);
      const items = options.filter(item => item.priority === priority || item.measurement === null)
        .map(item => item.measurement);
      if (items.includes(null) || items.some((item, i) =>
        items.slice(0, i).some(other => !equivalentMeasurements(item, other)))) {
        ranges.push(key);
      } else {
        const first = items[0];
        out.unit ??= first.unit;
        out[key] = Number((first.value * units[first.unit].cm / units[out.unit].cm).toFixed(3));
      }
    }
    for (const [key, items] of Object.entries(candidates)) {
      const values = new Set(items);
      if (values.has(null) || values.size !== 1) ranges.push(key);
      else out[key] = items[0];
    }
    const repeats = source.matchAll(/\b(?:stitch\s+)?(?:multiple|repeat)(?:\s+of\s+(\d+)\b(?:[ \t]*\(?[ \t]*\+[ \t]*(\d+)\b)?|\s*[:=]\s*(\d+)\s*\+\s*(\d+)\b)/gi);
    const repeat = [...repeats].find(match =>
      !/^(?:[.,]\d|[ \t]*\)?[ \t]*[- ]?[ \t]*(?:rows?|rnds?|rounds?|times?)\b)/i.test(source.slice(match.index + match[0].length)));
    if (repeat) {
      out.multiple = Number(repeat[1] || repeat[3]);
      out.extra = Number(repeat[2] || repeat[4] || 0);
    }
    return validate(out);
  }

  function reviewCandidate(candidate, source, ranges) {
    const local = extract(source, ranges);
    const reviewed = { ...candidate };
    if (local.construction) reviewed.construction = local.construction;
    for (const key of ranges) delete reviewed[key];
    return reviewed;
  }

  function mismatches(reference, input, plan) {
    const bottom = input.direction === "bottom";
    return [["Cuff", reference.cuffSts, bottom ? plan.start : plan.finish, "sts"],
      ["Armhole", reference.armSts, bottom ? plan.finish : plan.start, "sts"],
      ["Length", reference.rounds, plan.totalRows, input.construction === "flat" ? "rows" : "rounds"]]
      .filter(([, expected, actual]) => expected !== undefined && expected !== actual)
      .map(([name, expected, actual, unit]) => `${name}: pattern says ${expected} ${unit}; your plan gives ${actual} ${unit}.`);
  }

  const factLabels = {
    cuffStitches: /\bcuff(?: stitches)?(?: (?:starts|ends) at)?\s*[:=]?\s*$/i,
    armholeStitches: /\barmhole(?: stitches)?(?: (?:starts|ends) at)?\s*[:=]?\s*$/i,
    totalRows: /\btotal (?:rows|rounds)\s*[:=]?\s*$/i,
    shapingRows: /\bshaping (?:rows|rounds)\s*[:=]?\s*$/i,
    firstShapingRow: /\bfirst shaping (?:row|round)\s*[:=]?\s*$/i,
    stitchChange: /\bstitch change\s*[:=]?\s*$/i,
    checkpoints: /\b(?:checkpoint (?:row|round)|check at (?:row|round))\s*[:=]?\s*$/i,
    rawCuffTarget: /\braw cuff target\s*[:=]?\s*$/i,
    rawArmholeTarget: /\braw armhole target\s*[:=]?\s*$/i,
    stitchMultiple: /\bstitch multiple\s*[:=]?\s*$/i,
    extraStitches: /\bextra stitches\s*[:=]?\s*$/i,
    shapingRowLimit: /\bshaping (?:row|round) limit\s*[:=]?\s*$/i,
  };

  function guardExplanation(answer, facts) {
    const obj = parseJSON(answer);
    if (typeof obj?.explanation !== "string") return null;
    const text = obj.explanation.trim().normalize("NFKC");
    if (!text || text.length > 1200) return null;
    const words = /\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|first(?! shaping (?:row|round)\b)|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|half|quarter|dozen|double|triple|twice|once)\b/i;
    if (words.test(text) || /\b(?:minus|negative)\s+\d/i.test(text) ||
        /[\p{Nl}\p{No}]/u.test(text) || /\d\s*[/⁄]\s*\d/.test(text) ||
        /\b(?:[IVXLCDM]{2,}|[VXLCDM])\b/.test(text)) return null;
    const tokens = text.matchAll(/[+\-−]?(?:\p{Nd}+(?:[.,]\p{Nd}+)*|\.\p{Nd}+)(?:[eE][+\-]?\p{Nd}+)?/gu);
    for (const token of tokens) {
      const prefix = text.slice(0, token.index);
      const fact = Object.keys(factLabels).find(key => factLabels[key].test(prefix));
      if (!fact || ![facts[fact]].flat().some(number =>
        Number.isFinite(number) && String(number) === token[0].replace(/^\+/, ""))) return null;
    }
    return text;
  }

  const api = { extract, validate, parseJSON, reviewCandidate, mismatches, guardExplanation };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SleevePattern = api;
})(typeof window !== "undefined" ? window : globalThis);

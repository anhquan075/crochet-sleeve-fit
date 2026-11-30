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
  const count = "(\\d+(?:\\s*" + separator + "\\s*\\d+)?)\\b(?![.,]\\d)";
  const rowUnit = "(rows?|rnds?|rounds?)";
  const singleCount = text => /^\d+$/.test(text) ? Number(text) : undefined;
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
    return Object.keys(bounds).some(key => Object.hasOwn(out, key)) ? out : {};
  }

  function parseJSON(answer) {
    const clean = answer.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    try { return JSON.parse(clean); } catch { return null; }
  }

  function extract(text, ranges = []) {
    const out = {};
    const source = text.replace(/[^¼½¾″]+/g, part => part.normalize("NFKC"));
    const gauge = source.match(new RegExp(
      "\\bgauge\\s*[:–-]?\\s*" + number + "\\s*(?:sts?\\.?|stitches)\\s*(?:(?:and|[x×,])\\s*" +
      number + "\\s*(?:rows?|rounds?|rnds?)\\s*)?(?:per|over|across|=|/)\\s*" + number + "\\s*" + unit, "i"));
    const asUnit = label => label.toLowerCase() === "cm" ? "cm" : "in";
    if (gauge && value(gauge[3]) > 0) {
      out.unit = asUnit(gauge[4]);
      const factor = units[out.unit].swatch / value(gauge[3]);
      out.gaugeSt = Number((value(gauge[1]) * factor).toFixed(3));
      if (gauge[2]) out.gaugeRows = Number((value(gauge[2]) * factor).toFixed(3));
    }
    for (const [key, label] of [["cuff", "cuff|wrist"], ["arm", "upper[ -]arm|armhole"], ["length", "sleeve length|length"]]) {
      const prefix = "\\b(?:" + label + ")\\s*(circumference|(?:flat\\s+)?width|measures|around)?\\s*[:=–-]?\\s*(?=[(\\d¼½¾])";
      const labelled = source.match(new RegExp(prefix + "([^;\\n]+)", "i"));
      const line = labelled?.[2]
        .split(/(?:\.\s|,\s(?=[a-z])|\b(?:cuff|wrist|upper[ -]arm|armhole|(?:sleeve )?length|total|repeat)\s*:)/i)[0]
        .split(/\b(?:fits?|wrist|(?:upper[ -])?arm|body)\b/i)[0]
        .replace(/^\(\s*/, "");
      if (!line) continue;
      const size = number + "\\s*" + unit;
      const span = number + "(?:\\s*" + unit + ")?\\s*" + separator + "\\s*" + size;
      const circumference = "\\s*(?:in\\s+)?(?:circumference|around)\\b";
      const leading = line.match(new RegExp("^" + size, "i"));
      const stitchedSize = line.match(new RegExp("^\\d+\\s*(?:sts?|stitches)\\s*\\(\\s*" + size + "\\s*\\)", "i"));
      const labelledCircumference = /^(?:circumference|around)$/i.test(labelled[1]);
      const explicit = key !== "length" && ((labelledCircumference && leading) ||
        line.match(new RegExp(size + circumference, "i")));
      const measure = key === "length" ? line.match(new RegExp(size, "i")) : explicit || leading || stitchedSize;
      const stitches = key !== "length" && line.match(new RegExp("(?<![\\d.,])" + count + "\\s*(?:sts?|stitches)\\b", "i"));
      const range = (stitches && singleCount(stitches[1]) === undefined) ||
        line.split(/[()]/).some(part => new RegExp(span, "i").test(part) &&
          !/\b(?:ribbing|cuff band|worked for|deep|depth)\b/i.test(part));
      if (range) ranges.push(key);
      const isFlatWidth = /^flat\b/i.test(labelled[1]) || /\b(?:flat|across|diameter)\b/i.test(line);
      if (measure && !range && (explicit || (!isFlatWidth &&
          (key === "length" || !/\b(?:worked|for|deep|long|depth)\b/i.test(line))))) {
        const measuredUnit = asUnit(measure[2]);
        out.unit ??= measuredUnit;
        out[key] = Number((value(measure[1]) * units[measuredUnit].cm / units[out.unit].cm).toFixed(3));
      }
      if (key !== "length") {
        if (stitches) out[key + "Sts"] = singleCount(stitches[1]);
      } else {
        const rows = line.match(new RegExp("^" + count + "\\s*" + rowUnit + "\\b", "i"))
          || line.match(new RegExp("\\(\\s*" + count + "\\s*" + rowUnit + "\\s*\\)", "i"));
        if (rows) {
          out.rounds = singleCount(rows[1]);
          if (!/^row/i.test(rows[2])) out.construction = "round";
        }
      }
    }
    const labelFirst = source.match(new RegExp("\\btotal\\s+" + rowUnit + "\\s*[:=–-]?\\s*" + count, "i"));
    const countFirst = source.match(new RegExp("(?<![\\d.,])" + count + "\\s+" + rowUnit + "\\s+(?:total|in all)\\b", "i"));
    if (labelFirst || countFirst) {
      out.rounds = singleCount(labelFirst?.[2] ?? countFirst[1]);
      if (!/^row/i.test(labelFirst?.[1] ?? countFirst[2])) out.construction = "round";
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

  const api = { extract, validate, parseJSON, mismatches, guardExplanation };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SleevePattern = api;
})(typeof window !== "undefined" ? window : globalThis);

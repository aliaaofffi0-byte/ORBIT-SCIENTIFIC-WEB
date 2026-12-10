"use strict";
const fs = require("fs");
const path = require("path");
const { buildAliyaaStylePrompt } = require("./aliyaa-style");

let examplesCache = null;
function loadExamples() {
  if (examplesCache) return examplesCache;
  const file = path.join(__dirname, "data", "style-examples.jsonl");
  // review P3: the examples file is optional
  examplesCache = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean) : [];
  return examplesCache;
}

function normalize(text) {
  return String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function tokens(text) { return new Set(normalize(text).split(/\s+/).filter(x => x.length > 1)); }
function score(query, item) {
  const a=tokens(query), b=tokens(item.customer);
  if (!a.size || !b.size) return 0;
  let common=0; for (const x of a) if (b.has(x)) common++;
  return common / Math.sqrt(a.size*b.size);
}
function retrieveStyleExamples(customerMessage, limit=6) {
  return loadExamples().map(x => ({...x, _score:score(customerMessage,x)}))
    .filter(x=>x._score>0).sort((a,b)=>b._score-a._score).slice(0,limit)
    .map(x=>({customer:x.customer,assistant:x.assistant}));
}
function getStyleContext(customerMessage) {
  return buildAliyaaStylePrompt(retrieveStyleExamples(customerMessage, 6));
}
module.exports = { loadExamples, retrieveStyleExamples, getStyleContext };

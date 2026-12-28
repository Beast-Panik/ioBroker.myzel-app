"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var wetter_exports = {};
__export(wetter_exports, {
  HIMMEL: () => HIMMEL,
  WETTERQUELLE: () => WETTERQUELLE,
  WETTER_GILT_MS: () => WETTER_GILT_MS,
  WETTER_SEIT: () => WETTER_SEIT,
  liesWetter: () => liesWetter
});
module.exports = __toCommonJS(wetter_exports);
const WETTERQUELLE = "myzel-displays.0.quellen.wetter.json";
const WETTER_SEIT = 10;
const WETTER_GILT_MS = 3 * 60 * 6e4;
const HIMMEL = [
  "klar",
  "heiter",
  "bewoelkt",
  "nebel",
  "wind",
  "regen",
  "schneeregen",
  "schnee",
  "hagel",
  "gewitter"
];
function liesWetter(state, jetzt) {
  if (typeof (state == null ? void 0 : state.val) !== "string" || state.val === "") {
    return void 0;
  }
  let roh;
  try {
    roh = JSON.parse(state.val);
  } catch {
    return void 0;
  }
  if (!roh || typeof roh !== "object") {
    return void 0;
  }
  const { himmel, tag, zeit } = roh;
  const lage = HIMMEL.find((h) => h === himmel);
  if (!lage || typeof tag !== "boolean" || typeof zeit !== "number") {
    return void 0;
  }
  const bis = Math.min(zeit, jetzt) + WETTER_GILT_MS;
  return bis > jetzt ? { wetter: { himmel: lage, tag }, bis } : void 0;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  HIMMEL,
  WETTERQUELLE,
  WETTER_GILT_MS,
  WETTER_SEIT,
  liesWetter
});
//# sourceMappingURL=wetter.js.map

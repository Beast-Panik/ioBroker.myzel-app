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
var darstellung_exports = {};
__export(darstellung_exports, {
  DARSTELLUNG_SEIT: () => DARSTELLUNG_SEIT,
  HELLIGKEITEN: () => HELLIGKEITEN,
  THEMEN: () => THEMEN,
  alsDarstellung: () => alsDarstellung
});
module.exports = __toCommonJS(darstellung_exports);
const DARSTELLUNG_SEIT = 12;
const THEMEN = ["mitternacht", "kupfer", "neon", "spektrum"];
const HELLIGKEITEN = ["dunkel", "hell", "auto"];
function alsDarstellung(roh) {
  var _a, _b;
  const n = typeof roh === "object" && roh !== null ? roh : {};
  return {
    thema: (_a = THEMEN.find((t) => t === n.thema)) != null ? _a : "mitternacht",
    helligkeit: (_b = HELLIGKEITEN.find((h) => h === n.helligkeit)) != null ? _b : "dunkel"
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DARSTELLUNG_SEIT,
  HELLIGKEITEN,
  THEMEN,
  alsDarstellung
});
//# sourceMappingURL=darstellung.js.map

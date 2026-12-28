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
var kopplungslink_exports = {};
__export(kopplungslink_exports, {
  LINKFORMAT: () => LINKFORMAT,
  qrInhalt: () => qrInhalt
});
module.exports = __toCommonJS(kopplungslink_exports);
const LINKFORMAT = 1;
function qrInhalt(q) {
  const teile = [
    ["v", String(LINKFORMAT)],
    ["a", q.adapterId],
    ["f", q.fingerabdruck],
    ["g", q.geheimnis],
    ...q.adressen.map((h) => ["h", h])
  ];
  return `myzelapp://koppeln?${teile.map(([k, w]) => `${k}=${encodeURIComponent(w)}`).join("&")}`;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  LINKFORMAT,
  qrInhalt
});
//# sourceMappingURL=kopplungslink.js.map

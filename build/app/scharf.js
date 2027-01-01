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
var scharf_exports = {};
__export(scharf_exports, {
  GEHEN_MS: () => GEHEN_MS,
  SCHARF_SEIT: () => SCHARF_SEIT,
  Scharf: () => Scharf
});
module.exports = __toCommonJS(scharf_exports);
const SCHARF_SEIT = 15;
const GEHEN_MS = 6e4;
class Scharf {
  constructor(o) {
    this.o = o;
  }
  an = false;
  ab = 0;
  ablauf = Promise.resolve();
  // Bleibt auch über einen Neustart des Adapters
  async starte() {
    const { an, ab } = await this.o.ablage.lies();
    this.an = an;
    this.ab = an ? ab : 0;
  }
  // noch: Millisekunden bis dahin, damit die Uhr des Handys keine Rolle spielt
  nachricht(jetzt = Date.now()) {
    return this.an ? { an: true, ab: this.ab, noch: Math.max(0, this.ab - jetzt) } : { an: false };
  }
  // Über alarm.scharf stellt ein Skript erst um, wenn niemand mehr da ist; dann gilt es gleich
  setze(an, wer, mitGehzeit = false) {
    var _a;
    if (an !== this.an) {
      this.an = an;
      this.ab = an ? Date.now() + (mitGehzeit ? (_a = this.o.gehenMs) != null ? _a : GEHEN_MS : 0) : 0;
      this.o.log.info(`Alarm ${an ? "scharf" : "nicht mehr scharf"}, gestellt von ${wer}`);
      this.o.melde();
    }
    const { ab } = this;
    this.ablauf = this.ablauf.then(() => this.o.ablage.schreibe(an, ab)).catch((fehler) => this.o.log.error(`Alarm scharf: ${fehler.message}`));
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GEHEN_MS,
  SCHARF_SEIT,
  Scharf
});
//# sourceMappingURL=scharf.js.map

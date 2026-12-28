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
var uebersicht_exports = {};
__export(uebersicht_exports, {
  Uebersichtspflege: () => Uebersichtspflege
});
module.exports = __toCommonJS(uebersicht_exports);
class Uebersichtspflege {
  constructor(o) {
    this.o = o;
  }
  warten;
  stand = "";
  // Nacheinander, sonst könnte ein langsames Lesen einen neueren Stand überschreiben
  reihe = Promise.resolve();
  beendet = false;
  // Eine Kopplung ändert das Objekt der App mehrmals kurz nacheinander
  geaendert() {
    var _a;
    if (this.beendet || this.warten) {
      return;
    }
    this.warten = setTimeout(() => {
      this.warten = void 0;
      void this.aktualisiere();
    }, (_a = this.o.warteMs) != null ? _a : 1e3);
  }
  aktualisiere() {
    this.reihe = this.reihe.then(async () => {
      const json = JSON.stringify(await this.o.lies());
      if (!this.beendet && json !== this.stand) {
        await this.o.schreibe(json);
        this.stand = json;
      }
    }).catch((fehler) => this.o.log.warn(`\xDCbersicht f\xFCr Blockly nicht geschrieben: ${fehler.message}`));
    return this.reihe;
  }
  beende() {
    this.beendet = true;
    clearTimeout(this.warten);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Uebersichtspflege
});
//# sourceMappingURL=uebersicht.js.map

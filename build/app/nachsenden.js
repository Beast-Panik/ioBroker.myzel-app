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
var nachsenden_exports = {};
__export(nachsenden_exports, {
  Nachsender: () => Nachsender
});
module.exports = __toCommonJS(nachsenden_exports);
const GRUPPE = /^(zigbee2mqtt\.\d+\.group_\d+)\.(state|brightness|colortemp|color)$/;
const TEILE = ["state", "brightness", "colortemp", "color"];
const VERSUCHE = 5;
class Nachsender {
  constructor(quelle, log, pauseMs = 2500) {
    this.quelle = quelle;
    this.log = log;
    this.pauseMs = pauseMs;
  }
  gruppen = /* @__PURE__ */ new Map();
  beendet = false;
  async schreibe(id, val, kommentar) {
    var _a, _b;
    const [, gruppe, teil] = (_a = GRUPPE.exec(id)) != null ? _a : [];
    if (!gruppe) {
      await this.quelle.schreibe(id, val, kommentar);
      return;
    }
    const g = (_b = this.gruppen.get(gruppe)) != null ? _b : { offen: /* @__PURE__ */ new Map() };
    this.gruppen.set(gruppe, g);
    this.verwirfUeberholtes(g, teil, val);
    const eintrag = { val, kommentar, seit: Date.now(), versuche: 0 };
    g.offen.set(teil, eintrag);
    this.plane(gruppe, g);
    try {
      await this.quelle.schreibe(id, val, kommentar);
    } catch (fehler) {
      if (g.offen.get(teil) === eintrag) {
        g.offen.delete(teil);
      }
      throw fehler;
    }
  }
  beende() {
    this.beendet = true;
    for (const g of this.gruppen.values()) {
      clearTimeout(g.timer);
    }
    this.gruppen.clear();
  }
  // Nach „aus“ darf keine ältere Helligkeit oder Farbe die Lampe wieder einschalten, und umgekehrt kein älteres „aus“ sie
  // wieder ausschalten. Farbe und Lichtfarbe ersetzen einander.
  verwirfUeberholtes(g, teil, val) {
    var _a;
    g.offen.delete(teil);
    if (teil === "state") {
      if (val !== true) {
        g.offen.clear();
      }
      return;
    }
    if (((_a = g.offen.get("state")) == null ? void 0 : _a.val) === false) {
      g.offen.delete("state");
    }
    if (teil !== "brightness") {
      g.offen.delete(teil === "color" ? "colortemp" : "color");
    }
  }
  plane(gruppe, g) {
    clearTimeout(g.timer);
    g.timer = setTimeout(() => {
      this.pruefe(gruppe, g).catch(() => this.log.warn(`${gruppe}: Nachsenden fehlgeschlagen`));
    }, this.pauseMs);
  }
  async pruefe(gruppe, g) {
    const stand = await this.quelle.lies(TEILE.map((t) => `${gruppe}.${t}`));
    const an = stand[`${gruppe}.state`];
    for (const [teil, o] of [...g.offen]) {
      if (this.beendet || g.offen.get(teil) !== o) {
        continue;
      }
      const s = stand[`${gruppe}.${teil}`];
      const bestaetigt = !s || s.ack || s.val !== o.val || s.c !== o.kommentar;
      const inzwischenAus = teil !== "state" && (an == null ? void 0 : an.val) === false && an.ts > o.seit;
      if (bestaetigt || inzwischenAus || o.versuche >= VERSUCHE) {
        g.offen.delete(teil);
        continue;
      }
      o.versuche++;
      this.log.debug(`${gruppe}.${teil}: nicht best\xE4tigt, Versuch ${o.versuche + 1}`);
      await this.quelle.schreibe(`${gruppe}.${teil}`, o.val, o.kommentar);
    }
    if (this.beendet) {
      return;
    }
    if (g.offen.size > 0) {
      this.plane(gruppe, g);
    } else if (this.gruppen.get(gruppe) === g) {
      clearTimeout(g.timer);
      this.gruppen.delete(gruppe);
    }
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Nachsender
});
//# sourceMappingURL=nachsenden.js.map

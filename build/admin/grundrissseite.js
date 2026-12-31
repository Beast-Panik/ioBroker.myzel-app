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
var grundrissseite_exports = {};
__export(grundrissseite_exports, {
  GRUNDRISSBEFEHLE: () => GRUNDRISSBEFEHLE,
  Grundrissseite: () => Grundrissseite
});
module.exports = __toCommonJS(grundrissseite_exports);
var import_grundriss = require("../app/grundriss");
var import_eintraege = require("./eintraege");
const GRUNDRISSBEFEHLE = [
  "grundrissseite",
  "grundrissstand",
  "ladeGrundriss",
  "stelleGrundriss",
  "dreheGrundriss",
  "loescheGrundriss"
];
class Grundrissseite {
  constructor(o) {
    this.o = o;
  }
  async beantworte(befehl, roh) {
    var _a, _b, _c, _d, _e;
    if (befehl === "grundrissseite") {
      return (0, import_eintraege.seitenadresse)(this.o.namespace, "grundriss.html");
    }
    const katalog = this.o.katalog();
    if (!katalog) {
      return { fehler: "nichtBereit" };
    }
    const n = (0, import_eintraege.nachricht)(roh);
    const gelesen = (0, import_grundriss.alsGrundriss)(await this.o.ablage.lies());
    const bisher = Array.isArray(gelesen) ? void 0 : gelesen;
    switch (befehl) {
      case "grundrissstand":
        return this.stand(katalog, bisher);
      case "ladeGrundriss": {
        const plan = (0, import_grundriss.planAusDatei)(n.datei);
        if (Array.isArray(plan)) {
          return { fehler: "ungueltig", einzelheiten: plan };
        }
        return this.speichere(katalog, {
          plan,
          raeume: (_a = bisher == null ? void 0 : bisher.raeume) != null ? _a : {},
          stellen: (_b = bisher == null ? void 0 : bisher.stellen) != null ? _b : {},
          profile: (_c = bisher == null ? void 0 : bisher.profile) != null ? _c : katalog.alleProfile().map(([id]) => id),
          drehung: (_d = bisher == null ? void 0 : bisher.drehung) != null ? _d : 0
        });
      }
      case "stelleGrundriss": {
        if (!bisher) {
          return { fehler: "weg" };
        }
        const neu = (0, import_grundriss.alsGrundriss)({
          plan: bisher.plan,
          raeume: { ...bisher.raeume, ...(0, import_eintraege.nachricht)(n.raeume) },
          stellen: { ...bisher.stellen, ...(0, import_eintraege.nachricht)(n.stellen) },
          profile: (_e = n.profile) != null ? _e : bisher.profile,
          drehung: bisher.drehung
        });
        return Array.isArray(neu) ? { fehler: "ungueltig", einzelheiten: neu } : this.speichere(katalog, neu);
      }
      // Eine Vierteldrehung im Uhrzeigersinn weiter
      case "dreheGrundriss":
        return bisher ? this.speichere(katalog, { ...bisher, drehung: (bisher.drehung + 1) % 4 }) : { fehler: "weg" };
      case "loescheGrundriss":
        return this.speichere(katalog, void 0);
      default:
        return void 0;
    }
  }
  async speichere(katalog, g) {
    await this.o.ablage.schreibe(g);
    this.o.log.info(g ? "Grundriss gespeichert" : "Grundriss gel\xF6scht");
    this.o.geaendert(g);
    return { id: "", stand: this.stand(katalog, g) };
  }
  stand(katalog, g) {
    const alsText = (name) => {
      const p = g && (0, import_grundriss.platz)(g, name, katalog);
      return !p ? "" : "raum" in p ? `raum:${p.raum}` : `tuer:${p.tuer}`;
    };
    return {
      sprache: katalog.sprache,
      ...g && { plan: (0, import_grundriss.gedreht)(g) },
      raeume: (0, import_eintraege.raeumeFuerSeiten)(katalog),
      profile: katalog.alleProfile().map(([id, p]) => ({ id, name: p.name, sieht: (g == null ? void 0 : g.profile.includes(id)) === true })),
      zuordnung: g ? Object.fromEntries((0, import_grundriss.raumzuordnung)(g, katalog)) : {},
      stellen: this.o.stellen().map((name) => ({ name, platz: alsText(name) }))
    };
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GRUNDRISSBEFEHLE,
  Grundrissseite
});
//# sourceMappingURL=grundrissseite.js.map

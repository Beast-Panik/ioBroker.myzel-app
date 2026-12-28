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
var fernsehseite_exports = {};
__export(fernsehseite_exports, {
  FERNSEHBEFEHLE: () => FERNSEHBEFEHLE,
  Fernsehseite: () => Fernsehseite
});
module.exports = __toCommonJS(fernsehseite_exports);
var import_node_crypto = require("node:crypto");
var import_eintraege = require("./eintraege");
const FERNSEHBEFEHLE = ["fernsehstand", "fernsehcode", "fernsehNeu"];
class Fernsehseite {
  constructor(o) {
    this.o = o;
  }
  vorgang;
  beginne(betrieb) {
    const { gueltigBis } = betrieb.codekopplung.oeffne();
    const v = { id: (0, import_node_crypto.randomUUID)(), betrieb, gueltigBis, nimmtAn: false };
    this.vorgang = v;
    return { id: v.id, url: `/${(0, import_eintraege.seitenadresse)(this.o.namespace, "fernseher.html")}&vorgang=${v.id}` };
  }
  /** Der Dialog ist zu. Wahr, wenn ein Fernseher dazugekommen ist. */
  beende(id) {
    var _a;
    const v = this.vorgang;
    if ((v == null ? void 0 : v.id) !== id) {
      return false;
    }
    this.vorgang = void 0;
    v.betrieb.codekopplung.schliesse();
    return ((_a = v.ergebnis) == null ? void 0 : _a.art) === "gekoppelt";
  }
  async beantworte(befehl, roh) {
    var _a;
    const n = (0, import_eintraege.nachricht)(roh);
    const v = this.vorgang;
    if (!v || n.vorgang !== v.id) {
      return { fehler: "weg" };
    }
    let falsch = false;
    if (befehl === "fernsehNeu" && !v.nimmtAn && ((_a = v.ergebnis) == null ? void 0 : _a.art) !== "gekoppelt") {
      v.ergebnis = void 0;
      v.gueltigBis = v.betrieb.codekopplung.oeffne().gueltigBis;
    } else if (befehl === "fernsehcode" && !v.nimmtAn && !v.ergebnis && v.betrieb.codekopplung.offen) {
      falsch = !await this.kopple(v, n);
    }
    return this.stand(v, falsch);
  }
  async kopple(v, n) {
    var _a;
    const anfrage = v.betrieb.codekopplung.pruefe(typeof n.code === "string" ? n.code : "");
    if (!anfrage) {
      return false;
    }
    const profil = typeof n.profil === "string" ? v.betrieb.katalog.profil(n.profil) : void 0;
    v.nimmtAn = true;
    try {
      await v.betrieb.dienst.fernseherAnnehmen(anfrage, profil ? n.profil : "");
      v.ergebnis = { art: "gekoppelt", name: anfrage.nachricht.name, profil: (_a = profil == null ? void 0 : profil.name) != null ? _a : "" };
    } catch (fehler) {
      v.ergebnis = { art: "getrennt" };
      anfrage.verbindung.trenne();
      throw fehler;
    } finally {
      v.nimmtAn = false;
    }
    return true;
  }
  stand(v, falsch) {
    const { katalog, codekopplung, adressen } = v.betrieb;
    const kopf = { sprache: katalog.sprache, jetzt: Date.now() };
    if (v.ergebnis) {
      return { ...kopf, ...v.ergebnis };
    }
    if (!codekopplung.offen && !v.nimmtAn) {
      return { ...kopf, art: "abgelaufen" };
    }
    return {
      ...kopf,
      art: "offen",
      gueltigBis: v.gueltigBis,
      adressen: adressen(),
      wartende: codekopplung.wartende().map((a) => ({ name: a.nachricht.name, adresse: a.verbindung.herkunft.adresse })),
      voll: codekopplung.voll,
      ...falsch && { falsch: true },
      profile: (0, import_eintraege.profilliste)(katalog)
    };
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  FERNSEHBEFEHLE,
  Fernsehseite
});
//# sourceMappingURL=fernsehseite.js.map

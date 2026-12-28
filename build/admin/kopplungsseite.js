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
var kopplungsseite_exports = {};
__export(kopplungsseite_exports, {
  KOPPLUNGSBEFEHLE: () => KOPPLUNGSBEFEHLE,
  Kopplungsseite: () => Kopplungsseite
});
module.exports = __toCommonJS(kopplungsseite_exports);
var import_node_crypto = require("node:crypto");
var import_kopplungslink = require("../app/kopplungslink");
var import_eintraege = require("./eintraege");
var import_qr = require("./qr");
const KOPPLUNGSBEFEHLE = ["kopplungsstand", "kopplungsantwort", "kopplungNeu"];
const UHRFEHLER_MS = 5;
class Kopplungsseite {
  constructor(o) {
    this.o = o;
  }
  vorgang;
  /** Beginnt einen Vorgang und liefert seine ID und die Adresse der Seite dazu */
  beginne(betrieb) {
    const vorgang = {
      id: (0, import_node_crypto.randomUUID)(),
      betrieb,
      nummer: 0,
      schritt: { art: "abgelaufen" },
      gekoppelt: false,
      nimmtAn: false
    };
    this.vorgang = vorgang;
    this.neuerCode(vorgang);
    const url = `/${(0, import_eintraege.seitenadresse)(this.o.namespace, "koppeln.html")}&vorgang=${vorgang.id}`;
    return { id: vorgang.id, url };
  }
  /** Der Dialog ist zu: Code und offene Anfrage gelten nicht mehr. Wahr, wenn eine App dazugekommen ist. */
  beende(id) {
    const v = this.vorgang;
    if ((v == null ? void 0 : v.id) !== id) {
      return false;
    }
    this.vorgang = void 0;
    if (v.schritt.art === "anfrage") {
      v.betrieb.kopplung.ablehnen(v.schritt.anfrage);
    }
    v.betrieb.kopplung.brichAb();
    return v.gekoppelt;
  }
  async beantworte(befehl, roh) {
    const n = (0, import_eintraege.nachricht)(roh);
    const v = this.vorgang;
    if (!v || n.vorgang !== v.id) {
      return { fehler: "weg" };
    }
    if (befehl === "kopplungNeu") {
      if (this.schritt(v).art !== "code" && this.schritt(v).art !== "anfrage") {
        this.neuerCode(v);
      }
    } else if (befehl === "kopplungsantwort") {
      await this.antworte(v, n);
    }
    return this.stand(v, n.code);
  }
  neuerCode(v) {
    const b = v.betrieb;
    const adressen = b.adressen();
    if (adressen.length === 0) {
      v.schritt = { art: "keineAdresse" };
      return;
    }
    const { geheimnis, gueltigBis } = b.kopplung.starte();
    const link = (0, import_kopplungslink.qrInhalt)({ adapterId: b.adapterId, fingerabdruck: b.fingerabdruck, geheimnis, adressen });
    const nummer = ++v.nummer;
    v.schritt = { art: "code", gueltigBis, qr: (0, import_qr.qrPfad)(link) };
    void b.kopplung.warte(gueltigBis - Date.now() + 1e3).then((anfrage) => {
      if (v.nummer === nummer && v.schritt.art === "code") {
        v.schritt = anfrage ? { art: "anfrage", anfrage, gueltigBis } : { art: "abgelaufen" };
      }
    });
  }
  // Trennt sich das Handy, während die Rückfrage steht, gibt es nichts mehr zu entscheiden.
  schritt(v) {
    if (v.schritt.art === "anfrage" && !v.nimmtAn && !v.schritt.anfrage.verbindung.offen) {
      v.schritt = { art: Date.now() >= v.schritt.gueltigBis - UHRFEHLER_MS ? "abgelaufen" : "getrennt" };
    }
    return v.schritt;
  }
  async antworte(v, n) {
    var _a;
    const schritt = this.schritt(v);
    if (schritt.art !== "anfrage" || n.nummer !== v.nummer || v.nimmtAn) {
      return;
    }
    const { anfrage } = schritt;
    if (n.ja !== true) {
      v.betrieb.kopplung.ablehnen(anfrage);
      v.schritt = { art: "abgelehnt" };
      return;
    }
    const profil = typeof n.profil === "string" ? v.betrieb.katalog.profil(n.profil) : void 0;
    v.nimmtAn = true;
    try {
      const appId = await v.betrieb.dienst.kopplungAnnehmen(anfrage, profil ? n.profil : "");
      v.gekoppelt || (v.gekoppelt = appId !== void 0);
      v.schritt = appId ? { art: "gekoppelt", name: anfrage.nachricht.name, profil: (_a = profil == null ? void 0 : profil.name) != null ? _a : "" } : { art: "getrennt" };
    } finally {
      v.nimmtAn = false;
    }
  }
  // code: die Nummer des Codes, den die Seite schon zeigt. Der Link mit dem Geheimnis geht so nur einmal hinaus.
  stand(v, code) {
    const { katalog } = v.betrieb;
    const kopf = { sprache: katalog.sprache, jetzt: Date.now() };
    const s = this.schritt(v);
    switch (s.art) {
      case "code":
        return {
          ...kopf,
          art: "code",
          nummer: v.nummer,
          gueltigBis: s.gueltigBis,
          ...code !== v.nummer && { qr: s.qr }
        };
      case "anfrage": {
        const { name, geraet } = s.anfrage.nachricht;
        return {
          ...kopf,
          art: "anfrage",
          nummer: v.nummer,
          name,
          // Hat jemand anderes den QR-Code abfotografiert, fällt es hier auf, nicht erst danach.
          adresse: s.anfrage.verbindung.herkunft.adresse,
          android: geraet.android,
          appVersion: geraet.appVersion,
          profile: (0, import_eintraege.profilliste)(katalog)
        };
      }
      default:
        return { ...kopf, ...s };
    }
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  KOPPLUNGSBEFEHLE,
  Kopplungsseite
});
//# sourceMappingURL=kopplungsseite.js.map

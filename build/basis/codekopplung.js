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
var codekopplung_exports = {};
__export(codekopplung_exports, {
  Codekopplung: () => Codekopplung,
  kopplungscode: () => kopplungscode
});
module.exports = __toCommonJS(codekopplung_exports);
var import_node_crypto = require("node:crypto");
var import_grenzen = require("./grenzen");
var import_kern = require("./kern");
function kopplungscode(kontext, fingerabdruck, nAdapter, nGeraet, adapterId) {
  const h = (0, import_node_crypto.createHash)("sha256").update(kontext).update(Buffer.from([0])).update(fingerabdruck).update(nAdapter).update(nGeraet).update(adapterId, "utf8").digest();
  return String(h.readUInt32BE(0) % 1e6).padStart(6, "0");
}
class Codekopplung {
  constructor(o) {
    this.o = o;
    var _a;
    this.grenzen = (_a = o.grenzen) != null ? _a : import_grenzen.GRENZEN;
  }
  fenster;
  anfragen = /* @__PURE__ */ new Set();
  grenzen;
  oeffne() {
    this.schliesse();
    const ablauf = setTimeout(() => this.schliesse(), this.grenzen.einmalMs);
    ablauf.unref();
    const gueltigBis = Date.now() + this.grenzen.einmalMs;
    this.fenster = { gueltigBis, ablauf, angenommen: 0 };
    return { gueltigBis };
  }
  schliesse() {
    var _a;
    clearTimeout((_a = this.fenster) == null ? void 0 : _a.ablauf);
    this.fenster = void 0;
    this.verwirf("abgelaufen");
  }
  get offen() {
    return this.fenster !== void 0;
  }
  // Das Fenster nimmt keine weitere Anfrage mehr an
  get voll() {
    var _a, _b;
    return ((_b = (_a = this.fenster) == null ? void 0 : _a.angenommen) != null ? _b : 0) >= this.grenzen.codeAnfragen;
  }
  // Geräte, die gerade ihren Code zeigen
  wartende() {
    return [...this.anfragen].filter((a) => a.code && a.verbindung.offen);
  }
  // Die erste Nachricht, schon gegen das Schema geprüft (weitere in anmeldung.ts)
  nimm(v, nachricht) {
    if (!this.fenster) {
      v.sendeFehler("aus");
      v.schliesse(import_kern.SCHLIESSCODE.abgelehnt, "aus");
      return;
    }
    if (this.voll) {
      v.sendeFehler("zuviel");
      v.schliesse(import_kern.SCHLIESSCODE.zuviel, "zu viele Kopplungsanfragen");
      this.o.log.warn(`Kopplungsanfrage von ${v.herkunft.adresse} abgewiesen: zu viele in diesem Fenster`);
      return;
    }
    this.fenster.angenommen++;
    const nAdapter = (0, import_node_crypto.randomBytes)(16);
    const anfrage = { verbindung: v, nachricht };
    this.anfragen.add(anfrage);
    v.beiTrennung(() => this.anfragen.delete(anfrage));
    v.empfaenger = (text) => this.aufdecken(anfrage, nAdapter, text);
    v.sende({ t: "kopplung", adapter: this.o.adapterId, n: nAdapter.toString("base64url") });
  }
  // Eingabe im Admin; Leerzeichen sind erlaubt, weil das Gerät den Code in Dreiergruppen zeigt. Passt der Code, ist das
  // Fenster zu und die Anfrage gehört dem Aufrufer.
  pruefe(eingabe) {
    var _a;
    const code = eingabe.replace(/\s+/g, "");
    const passend = /^\d{6}$/.test(code) ? this.wartende().filter((a) => (0, import_node_crypto.timingSafeEqual)(Buffer.from(code), Buffer.from(a.code))) : [];
    if (passend.length !== 1) {
      this.o.log.warn("Kopplung mit Code: falscher Code eingegeben");
      return void 0;
    }
    this.anfragen.delete(passend[0]);
    clearTimeout((_a = this.fenster) == null ? void 0 : _a.ablauf);
    this.fenster = void 0;
    this.verwirf("abgelehnt");
    return passend[0];
  }
  verwirf(code) {
    for (const { verbindung } of this.anfragen) {
      verbindung.sendeFehler(code);
      verbindung.schliesse(import_kern.SCHLIESSCODE[code], code);
    }
    this.anfragen.clear();
  }
  aufdecken(anfrage, nAdapter, text) {
    const v = anfrage.verbindung;
    const ablehnen = (grund) => {
      this.anfragen.delete(anfrage);
      v.sendeFehler("ungueltig", { text: grund });
      v.schliesse(import_kern.SCHLIESSCODE.ungueltig, "ungueltig");
      this.o.log.warn(`Kopplungsanfrage von ${v.herkunft.adresse} abgewiesen: ${grund}`);
    };
    if (anfrage.code) {
      ablehnen("weitere Nachricht vor Abschluss der Kopplung");
      return;
    }
    const gelesen = this.o.pruefer.lies(text, Date.now());
    if (gelesen.art !== "nachricht" || gelesen.nachricht.t !== "aufdecken") {
      ablehnen(gelesen.art === "ungueltig" ? gelesen.grund : "aufdecken erwartet");
      return;
    }
    const nGeraet = Buffer.from(gelesen.nachricht.n, "base64url");
    const zusage = (0, import_node_crypto.createHash)("sha256").update(nGeraet).digest();
    if (!(0, import_node_crypto.timingSafeEqual)(zusage, Buffer.from(anfrage.nachricht.zusage, "base64url"))) {
      ablehnen("Zahl passt nicht zur Zusage");
      return;
    }
    const fingerabdruck = Buffer.from(this.o.fingerabdruck, "base64url");
    anfrage.code = kopplungscode(this.o.kontext, fingerabdruck, nAdapter, nGeraet, this.o.adapterId);
    v.fristErfuellt();
    this.o.log.info(`Kopplungsanfrage von ${v.herkunft.adresse}, wartet auf den Code im Admin`);
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Codekopplung,
  kopplungscode
});
//# sourceMappingURL=codekopplung.js.map

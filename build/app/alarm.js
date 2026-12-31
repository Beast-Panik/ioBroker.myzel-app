"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var alarm_exports = {};
__export(alarm_exports, {
  ALARM_SEIT: () => ALARM_SEIT,
  Alarm: () => Alarm,
  liesMelder: () => liesMelder
});
module.exports = __toCommonJS(alarm_exports);
var import_node_util = require("node:util");
var import_schema = require("../basis/schema");
var import_adapter_an_app_schema = __toESM(require("../../protokoll/v1/adapter-an-app.schema.json"));
var import_gemeinsam_schema = __toESM(require("../../protokoll/v1/gemeinsam.schema.json"));
var import_rechte = require("./rechte");
var import_werte = require("./werte");
const ALARM_SEIT = 13;
const RUECKDATIEREN_MS = 10 * 6e4;
const pruefeMelder = (0, import_schema.erstellePruefer)(
  {
    type: "object",
    required: ["ort", "id"],
    properties: {
      ort: { type: "string", minLength: 1, maxLength: 60, pattern: "\\S" },
      id: { $ref: `${import_gemeinsam_schema.default.$id}#/$defs/objektId` }
    }
  },
  [import_gemeinsam_schema.default]
);
const pruefeVerlauf = (0, import_schema.erstellePruefer)({ $ref: `${import_adapter_an_app_schema.default.$id}#/$defs/alarm/properties/verlauf` }, [import_gemeinsam_schema.default, import_adapter_an_app_schema.default]);
const MELDER_BIS = 100;
const VERLAUF_BIS = 100;
const VORLAUF_MS = 5e3;
function liesMelder(roh, log) {
  const melder = [];
  for (const [i, zeile] of (Array.isArray(roh) ? roh : []).entries()) {
    const fehler = pruefeMelder(zeile);
    if (fehler.length > 0) {
      log == null ? void 0 : log.warn(`Alarm, Melder in Zeile ${i + 1} \xFCbergangen: ${fehler.join("; ")}`);
    } else if (melder.length === MELDER_BIS) {
      log == null ? void 0 : log.warn(`Alarm: mehr als ${MELDER_BIS} Melder, die \xFCbrigen z\xE4hlen nicht`);
      break;
    } else {
      const { ort, id } = zeile;
      melder.push({ ort: ort.trim(), id });
    }
  }
  return melder;
}
const wahr = (val) => val === true || val === 1;
class Alarm {
  constructor(o) {
    this.o = o;
    this.ids = new Set(o.melder.map((m) => m.id));
  }
  seit = 0;
  staende = /* @__PURE__ */ new Map();
  arten = /* @__PURE__ */ new Map();
  ids;
  letzter;
  verlauf = [];
  // Erst mit den Ständen aller Melder steht fest, was zuerst kam
  gelesen = false;
  // Schreibvorgänge und Abos in der Reihenfolge, in der Alarm und Entwarnung kamen
  ablauf = Promise.resolve();
  vorgemerktSeit;
  // Ein Alarm bleibt auch über einen Neustart des Adapters
  async starte() {
    for (const id of this.ids) {
      const common = await this.o.quelle.objekt(id);
      if (!common) {
        this.o.log.warn(`Alarm: Den Melder ${id} gibt es nicht`);
      }
      this.arten.set(id, common && (0, import_rechte.wertart)(id, common) === "offen" ? "offen" : "bewegung");
    }
    const { aktiv, seit, verlauf } = await this.o.ablage.lies();
    if (aktiv) {
      const brauchbar = seit > 0 && Array.isArray(verlauf) && pruefeVerlauf(verlauf).length === 0;
      this.beginne(seit > 0 ? seit : Date.now(), brauchbar ? verlauf : []);
      await this.ablauf;
    }
  }
  darf(profil) {
    return this.o.profile.has(profil);
  }
  get stand() {
    return this.letzter;
  }
  // alarm.seit aus einem Skript, vor alarm.aktiv geschrieben
  merkeSeit(val) {
    this.vorgemerktSeit = typeof val === "number" && Number.isFinite(val) ? Math.round(val) : void 0;
  }
  setze(an, wer) {
    if (!an) {
      this.beende(wer);
      return;
    }
    const jetzt = Date.now();
    const v = this.vorgemerktSeit;
    this.vorgemerktSeit = void 0;
    if (this.seit > 0) {
      this.schreibe();
      return;
    }
    this.o.log.warn(`Alarm ausgel\xF6st von ${wer}`);
    this.beginne(v !== void 0 && v <= jetzt && v > jetzt - RUECKDATIEREN_MS ? v : jetzt);
  }
  // seit: welchen Alarm die App zeigte. Hat inzwischen ein neuer begonnen, gilt ihre Entwarnung dem nicht.
  entwarnung(seit, wer) {
    if (this.seit > 0 && seit === this.seit) {
      this.beende(wer);
    }
  }
  geaendert(id, state) {
    if (this.seit > 0) {
      this.nimm(id, state);
      this.melde();
    }
  }
  beginne(seit, verlauf = []) {
    this.seit = seit;
    this.verlauf = verlauf;
    this.gelesen = false;
    this.schreibe();
    this.reihe(async () => {
      if (this.seit !== seit) {
        return;
      }
      await this.o.stelle.ersetze(this, /* @__PURE__ */ new Set(), this.ids);
      const werte = await this.o.quelle.lies([...this.ids]);
      for (const id of this.ids) {
        if (!this.staende.has(id)) {
          this.nimm(id, werte[id]);
        }
      }
      this.gelesen = true;
      this.schreibeVerlauf();
      this.melde();
    });
    this.melde();
  }
  beende(wer) {
    const lief = this.seit > 0;
    this.seit = 0;
    this.schreibe();
    if (!lief) {
      return;
    }
    this.o.log.info(`Entwarnung von ${wer}`);
    this.letzter = void 0;
    this.o.melde(void 0);
    this.reihe(async () => {
      await this.o.stelle.ersetze(this, this.ids, /* @__PURE__ */ new Set());
      this.staende.clear();
    });
  }
  nimm(id, state) {
    var _a;
    const z = (0, import_werte.alsZustand)(state, true);
    this.staende.set(id, z && z.val !== null ? { an: wahr(z.val), zeit: (_a = z.seit) != null ? _a : z.ts } : null);
  }
  melde() {
    if (this.seit === 0) {
      return;
    }
    const stellen = this.stellen();
    if (this.gelesen && this.fuehreFort(stellen)) {
      this.schreibeVerlauf();
    }
    const stand = { seit: this.seit, stellen, verlauf: this.verlauf.map((m) => ({ ...m })) };
    if (!(0, import_node_util.isDeepStrictEqual)(stand, this.letzter)) {
      this.letzter = stand;
      this.o.melde(stand);
    }
  }
  // true: Es kam etwas dazu oder etwas endete
  fuehreFort(stellen) {
    var _a;
    const ab = this.seit - VORLAUF_MS;
    let neu = false;
    for (const s of [...stellen].sort((a, b) => {
      var _a2, _b;
      return ((_a2 = a.zeit) != null ? _a2 : 0) - ((_b = b.zeit) != null ? _b : 0);
    })) {
      if (s.zeit === void 0) {
        continue;
      }
      const letzte = this.verlauf.findLast((m) => m.name === s.name && m.art === s.art);
      const dauertAn = letzte !== void 0 && letzte.bis === void 0;
      if (s.jetzt ? dauertAn : !dauertAn && s.zeit <= ((_a = letzte == null ? void 0 : letzte.bis) != null ? _a : ab - 1)) {
        continue;
      }
      if (dauertAn) {
        letzte.bis = s.zeit;
      } else if (s.jetzt && s.art === "offen" && s.zeit < ab) {
        continue;
      } else {
        this.merke(s, s.zeit);
      }
      neu = true;
    }
    return neu;
  }
  merke(s, zeit) {
    var _a;
    const oben = this.verlauf.at(-1);
    if (oben && oben.name === s.name && oben.art === s.art) {
      if (s.art === "offen") {
        oben.von = zeit;
      }
      if (s.jetzt) {
        delete oben.bis;
      } else {
        oben.bis = zeit;
      }
      return;
    }
    const nr = ((_a = oben == null ? void 0 : oben.nr) != null ? _a : 0) + 1;
    this.verlauf.push({ nr, name: s.name, art: s.art, von: zeit, ...!s.jetzt && { bis: zeit } });
    if (this.verlauf.length > VERLAUF_BIS) {
      this.verlauf.splice(1, 1);
    }
  }
  schreibeVerlauf() {
    const verlauf = this.verlauf.map((m) => ({ ...m }));
    this.reihe(() => this.o.ablage.schreibeVerlauf(verlauf));
  }
  stellen() {
    var _a, _b, _c;
    const stellen = /* @__PURE__ */ new Map();
    for (const { ort, id } of this.o.melder) {
      const art = (_a = this.arten.get(id)) != null ? _a : "bewegung";
      const schluessel = `${art}:${ort}`;
      const s = (_b = stellen.get(schluessel)) != null ? _b : { name: ort, art, jetzt: false };
      stellen.set(schluessel, s);
      const z = this.staende.get(id);
      if (!z) {
        continue;
      }
      if (z.an === s.jetzt ? z.zeit > ((_c = s.zeit) != null ? _c : 0) : z.an) {
        s.zeit = z.zeit;
      }
      s.jetzt || (s.jetzt = z.an);
    }
    return [...stellen.values()];
  }
  schreibe() {
    const seit = this.seit;
    this.reihe(() => this.o.ablage.schreibe(seit > 0, seit));
  }
  reihe(schritt) {
    this.ablauf = this.ablauf.then(schritt).catch((fehler) => this.o.log.error(`Alarm: ${fehler.message}`));
  }
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  ALARM_SEIT,
  Alarm,
  liesMelder
});
//# sourceMappingURL=alarm.js.map

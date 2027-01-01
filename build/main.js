"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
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
var utils = __toESM(require("@iobroker/adapter-core"));
var import_gemeinsam_schema = __toESM(require("../protokoll/v1/gemeinsam.schema.json"));
var import_geraete = require("./admin/geraete");
var import_fernseite = require("./admin/fernseite");
var import_fernsehseite = require("./admin/fernsehseite");
var import_grundrissseite = require("./admin/grundrissseite");
var import_kartenseite = require("./admin/kartenseite");
var import_kopplungsseite = require("./admin/kopplungsseite");
var import_profilseite = require("./admin/profilseite");
var import_raumseite = require("./admin/raumseite");
var import_zonenseite = require("./admin/zonenseite");
var import_alarm = require("./app/alarm");
var import_grundriss = require("./app/grundriss");
var import_fernzugang = require("./app/fernzugang");
var import_katalog = require("./app/katalog");
var import_objekte = require("./app/objekte");
var import_rechte = require("./app/rechte");
var import_umstellung = require("./app/umstellung");
var import_server = require("./app/server");
var import_uebersicht = require("./app/uebersicht");
var import_wetter = require("./app/wetter");
var import_kodierung = require("./basis/kodierung");
var import_schema = require("./basis/schema");
var import_zertifikat = require("./basis/zertifikat");
var import_einstellungen = require("./einstellungen");
var import_heimnetz = require("./basis/heimnetz");
const PRODUKT = "myzel-app";
const IDENTITAET = "identitaet";
const FERNZUGANG = "fernzugang";
const GRUNDRISS = "grundriss";
const pruefeAdapterId = (0, import_schema.erstellePruefer)({ $ref: `${import_gemeinsam_schema.default.$id}#/$defs/adapterId` }, [import_gemeinsam_schema.default]);
function alsJson(roh) {
  try {
    return JSON.parse(String(roh));
  } catch {
    return void 0;
  }
}
class MyzelApp extends utils.Adapter {
  server;
  katalog;
  betrieb;
  uebersicht;
  seiten = [];
  beendet = false;
  constructor(options = {}) {
    super({
      ...options,
      name: "myzel-app"
    });
    this.on("ready", this.onReady.bind(this));
    this.on("stateChange", (id, state) => {
      var _a;
      return (_a = this.server) == null ? void 0 : _a.geaendert(id, state);
    });
    this.on("objectChange", (id, objekt) => {
      var _a, _b, _c, _d, _e;
      (_a = this.katalog) == null ? void 0 : _a.geaendert(id, objekt);
      if ((0, import_objekte.appIdAus)(this.namespace, id)) {
        (_c = (_b = this.server) == null ? void 0 : _b.fern) == null ? void 0 : _c.appsGeaendert();
        (_d = this.uebersicht) == null ? void 0 : _d.geaendert();
      } else if (id === "system.config" || id.startsWith(`${this.namespace}.zonen.`)) {
        (_e = this.uebersicht) == null ? void 0 : _e.geaendert();
      }
    });
    this.on("message", (obj) => void this.beantworte(obj));
    this.on("unload", this.onUnload.bind(this));
  }
  async onReady() {
    const kopplungsseite = new import_kopplungsseite.Kopplungsseite({ namespace: this.namespace });
    const fernsehseite = new import_fernsehseite.Fernsehseite({ namespace: this.namespace });
    const betrieb = () => this.betrieb;
    new import_geraete.Geraete(
      this,
      new import_geraete.Verwaltung({ namespace: this.namespace, log: this.log, betrieb, kopplungsseite, fernsehseite })
    );
    const objekte = new import_objekte.IoBrokerQuelle(this);
    const seite = {
      namespace: this.namespace,
      katalog: () => this.katalog,
      ablage: new import_objekte.IoBrokerAblage(this),
      log: this.log,
      alleObjekte: () => objekte.alleObjekte(),
      aendereRaum: (raum, aendere) => objekte.aendereRaum(raum, aendere)
    };
    this.seiten = [
      [import_kopplungsseite.KOPPLUNGSBEFEHLE, kopplungsseite],
      [import_fernsehseite.FERNSEHBEFEHLE, fernsehseite],
      [import_kartenseite.KARTENBEFEHLE, new import_kartenseite.Kartenseite(seite)],
      [import_profilseite.PROFILBEFEHLE, new import_profilseite.Profilseite(seite)],
      [import_raumseite.RAUMBEFEHLE, new import_raumseite.Raumseite(seite)],
      [
        import_grundrissseite.GRUNDRISSBEFEHLE,
        new import_grundrissseite.Grundrissseite({
          namespace: this.namespace,
          katalog: () => this.katalog,
          ablage: this.grundrissablage(),
          // Mängel nennt schon der Start
          stellen: () => [...new Set((0, import_alarm.liesMelder)(this.config.alarmmelder).map((m) => m.ort))],
          geaendert: (g) => {
            var _a;
            return (_a = this.server) == null ? void 0 : _a.dienst.grundrissGeaendert(g);
          },
          log: this.log
        })
      ],
      [import_fernseite.FERNBEFEHLE, new import_fernseite.Fernseite({ namespace: this.namespace, betrieb: () => this.fernbetrieb() })],
      [
        import_zonenseite.ZONENBEFEHLE,
        new import_zonenseite.Zonenseite({
          ...seite,
          apps: () => {
            var _a;
            return (_a = this.betrieb) == null ? void 0 : _a.ablage;
          },
          vorschlaege: () => {
            var _a, _b;
            return (_b = (_a = this.betrieb) == null ? void 0 : _a.dienst.mittelpunktvorschlaege()) != null ? _b : [];
          }
        })
      ]
    ];
    try {
      await this.starte();
    } catch (fehler) {
      this.log.error(`Start fehlgeschlagen, der Server l\xE4uft nicht: ${fehler.message}`);
    }
  }
  async starte() {
    await this.setStateAsync("info.connection", false, true);
    await this.setStateAsync("info.fernzugang", false, true);
    const fehler = (0, import_einstellungen.pruefeEinstellungen)(this.config);
    if (fehler.length > 0) {
      this.log.error(`Einstellungen ung\xFCltig, der Server startet nicht: ${fehler.join("; ")}`);
      return;
    }
    const identitaet = await this.identitaet();
    if (!identitaet) {
      return;
    }
    const fp = (0, import_zertifikat.fingerabdruck)(identitaet.zertifikat);
    this.log.info(`Fingerabdruck des Zertifikats: ${fp}`);
    const quelle = new import_objekte.IoBrokerQuelle(this);
    const ablage = new import_objekte.IoBrokerAblage(this);
    const adressen = () => this.config.adressen.length > 0 ? this.config.adressen : (0, import_heimnetz.automatischeAdressen)(this.config.port);
    await (0, import_umstellung.stelleUm)(this.namespace, quelle, this.config, ablage, this.log).catch(
      (fehler2) => this.log.error(`Umstellung auf Karten- und Profilobjekte: ${fehler2.message}`)
    );
    const katalog = new import_katalog.Katalog(this.namespace, this.log, quelle);
    await this.subscribeForeignObjectsAsync("*");
    await katalog.lade();
    this.katalog = katalog;
    this.log.info(
      `${katalog.anzahl} Datenpunkte, ${katalog.karten().length} Karten und ${katalog.alleProfile().length} Profile im Katalog`
    );
    for (const mangel of (0, import_rechte.kartenmaengel)(katalog)) {
      this.log.warn(mangel);
    }
    const roh = await this.grundrissablage().lies();
    const grundriss = roh === void 0 ? void 0 : (0, import_grundriss.alsGrundriss)(roh);
    if (Array.isArray(grundriss)) {
      this.log.warn(`Grundriss unbrauchbar, die Apps bekommen keinen: ${grundriss.join("; ")}`);
    }
    const server = await (0, import_server.starteServer)({
      adapterId: identitaet.adapterId,
      namespace: this.namespace,
      identitaet,
      ablage,
      katalog,
      zustaende: quelle,
      port: this.config.port,
      adressen,
      log: this.log,
      zustand: (laeuft) => void this.setStateAsync("info.connection", laeuft, true),
      nachlaufMs: this.config.nachlaufMin * 6e4,
      textLaenge: this.config.textLaenge,
      hinweisFristMs: this.config.hinweisFristMin * 6e4,
      alarm: {
        melder: this.config.alarmmelder,
        profile: this.config.alarmprofile,
        ablage: this.alarmablage(),
        scharf: this.config.alarmscharf ? this.scharfablage() : void 0
      },
      grundriss: Array.isArray(grundriss) ? void 0 : grundriss,
      fernablage: { lies: () => this.liesFernzugang(), schreibe: (e) => this.schreibeFernzugang(e) },
      fernVerbunden: (ja) => void this.setStateAsync("info.fernzugang", ja, true)
    });
    if (this.beendet) {
      await server.beende();
      return;
    }
    this.server = server;
    this.betrieb = {
      adapterId: identitaet.adapterId,
      fingerabdruck: fp,
      adressen,
      kopplung: server.kopplung,
      codekopplung: server.codekopplung,
      dienst: server.dienst,
      katalog,
      ablage,
      adminOhneAnmeldung: () => this.adminOhneAnmeldung()
    };
    await this.subscribeStatesAsync("alarm.*");
    for (const id of ["alarm.aktiv", "alarm.scharf", "alarm.abwesend"]) {
      const state = await this.getStateAsync(id);
      if (state && !state.ack) {
        server.geaendert(`${this.namespace}.${id}`, state);
      }
    }
    await this.subscribeStatesAsync("apps.*.hinweis.senden");
    await server.dienst.holeHinweiseNach();
    await this.subscribeForeignStatesAsync(import_wetter.WETTERQUELLE);
    server.geaendert(import_wetter.WETTERQUELLE, await this.getForeignStateAsync(import_wetter.WETTERQUELLE).catch(() => null));
    this.uebersicht = new import_uebersicht.Uebersichtspflege({
      lies: () => this.liesUebersicht(ablage, katalog),
      schreibe: (json) => this.setStateAsync("info.uebersicht", json, true),
      log: this.log
    });
    await this.uebersicht.aktualisiere();
    const offen = await this.adminOhneAnmeldung().catch(() => []);
    if (offen.length > 0) {
      this.log.warn((0, import_geraete.adminOffen)(offen).de);
    }
  }
  // Die Seiten in den Reitern Karten, Räume, Profile, Fernzugang und Zonen (admin/jsonConfig.json) und im Dialog zum
  // Koppeln
  async beantworte(obj) {
    var _a, _b, _c;
    if ((obj == null ? void 0 : obj.command) === "alarmprofile" && obj.callback) {
      const profile = (_b = (_a = this.katalog) == null ? void 0 : _a.alleProfile()) != null ? _b : [];
      this.sendTo(
        obj.from,
        obj.command,
        profile.map(([value, p]) => ({ value, label: p.name })),
        obj.callback
      );
      return;
    }
    const seite = (_c = this.seiten.find(([befehle]) => befehle.includes(obj == null ? void 0 : obj.command))) == null ? void 0 : _c[1];
    if (!(obj == null ? void 0 : obj.callback) || !seite) {
      return;
    }
    let antwort;
    try {
      antwort = await seite.beantworte(obj.command, obj.message);
    } catch (fehler) {
      this.log.warn(`${obj.command}: ${fehler.message}`);
      antwort = { fehler: "gescheitert", einzelheiten: [fehler.message] };
    }
    this.sendTo(obj.from, obj.command, antwort != null ? antwort : null, obj.callback);
  }
  alarmablage() {
    return {
      lies: async () => {
        var _a, _b, _c;
        return {
          aktiv: ((_a = await this.getStateAsync("alarm.aktiv")) == null ? void 0 : _a.val) === true,
          seit: Number((_b = await this.getStateAsync("alarm.seit")) == null ? void 0 : _b.val) || 0,
          verlauf: alsJson((_c = await this.getStateAsync("alarm.verlauf")) == null ? void 0 : _c.val)
        };
      },
      schreibe: async (aktiv, seit) => {
        if (aktiv) {
          await this.setStateAsync("alarm.seit", seit, true);
        }
        await this.setStateAsync("alarm.aktiv", aktiv, true);
      },
      schreibeVerlauf: async (verlauf) => {
        await this.setStateAsync("alarm.verlauf", JSON.stringify(verlauf), true);
      }
    };
  }
  scharfablage() {
    return {
      lies: async () => {
        var _a, _b;
        return {
          an: ((_a = await this.getStateAsync("alarm.scharf")) == null ? void 0 : _a.val) === true,
          ab: Number((_b = await this.getStateAsync("alarm.scharfAb")) == null ? void 0 : _b.val) || 0
        };
      },
      schreibe: async (an, ab) => {
        await this.setStateAsync("alarm.scharfAb", ab, true);
        await this.setStateAsync("alarm.scharf", an, true);
        await this.setStateAsync("alarm.abwesend", an, true);
      }
    };
  }
  // Eigenes Objekt wie identitaet: Eine alte Admin-Seite schriebe sonst beim Speichern den vorigen Plan zurück
  grundrissablage() {
    return {
      lies: async () => {
        var _a;
        return (_a = await this.getObjectAsync(GRUNDRISS)) == null ? void 0 : _a.native;
      },
      schreibe: async (g) => {
        if (g) {
          await this.setObjectAsync(GRUNDRISS, {
            type: "config",
            common: { name: { de: "Grundriss f\xFCr die Apps", en: "Floor plan for the apps" } },
            native: g
          });
        } else if (await this.getObjectAsync(GRUNDRISS)) {
          await this.delObjectAsync(GRUNDRISS);
        }
      }
    };
  }
  async liesUebersicht(ablage, katalog) {
    const apps = [];
    for (const appId of await ablage.alle()) {
      const app = await ablage.lies(appId);
      if (app) {
        apps.push([app.name, appId]);
      }
    }
    apps.sort(([a, x], [b, y]) => a.localeCompare(b, katalog.sprache) || x.localeCompare(y));
    return { apps, zonen: katalog.zonen().map(([id, zone]) => [zone.name, id]) };
  }
  fernbetrieb() {
    var _a;
    const fern = (_a = this.server) == null ? void 0 : _a.fern;
    const b = this.betrieb;
    const katalog = this.katalog;
    return fern && b && katalog ? { fern, ablage: b.ablage, verbindungen: () => b.dienst.verbindungen(), sprache: katalog.sprache } : void 0;
  }
  async adminOhneAnmeldung() {
    const praefix = "system.adapter.admin.";
    const ansicht = await this.getObjectViewAsync("system", "instance", {
      startkey: praefix,
      endkey: `${praefix}\u9999`
    });
    return ansicht.rows.filter((r) => {
      var _a, _b, _c;
      return ((_b = (_a = r.value) == null ? void 0 : _a.common) == null ? void 0 : _b.enabled) === true && ((_c = r.value.native) == null ? void 0 : _c.auth) !== true;
    }).map((r) => r.id.slice("system.adapter.".length));
  }
  // Eigenes Objekt statt Instanz-Einstellungen: Eine Admin-Seite, die vor dem ersten Start geöffnet wurde, schreibt beim
  // Speichern ihren alten Stand zurück und würde die Identität sonst löschen. Alle Apps müssten dann neu koppeln.
  async identitaet() {
    const objekt = await this.getObjectAsync(IDENTITAET);
    if (!objekt) {
      const adapterId2 = (0, import_kodierung.neueAdapterId)();
      const neu = (0, import_zertifikat.erzeugeIdentitaet)(PRODUKT, adapterId2);
      await this.setObjectAsync(IDENTITAET, {
        type: "config",
        common: { name: { de: "Identit\xE4t f\xFCr die Apps", en: "Identity for the apps" } },
        native: { adapterId: adapterId2, zertifikat: neu.zertifikat, schluessel: this.encrypt(neu.schluessel) }
      });
      this.log.info("Schl\xFCssel und Zertifikat erzeugt");
      return { adapterId: adapterId2, ...neu };
    }
    const { adapterId, zertifikat, schluessel } = objekt.native;
    let grund = "unvollst\xE4ndig";
    let gespeichert;
    if (typeof adapterId === "string" && typeof zertifikat === "string" && typeof schluessel === "string") {
      gespeichert = { adapterId, zertifikat, schluessel: this.decrypt(schluessel) };
      grund = pruefeAdapterId(adapterId).length > 0 ? "Adapter-ID ung\xFCltig" : (0, import_zertifikat.pruefeIdentitaet)(PRODUKT, adapterId, gespeichert);
    }
    if (grund) {
      this.log.error(
        `Identit\xE4t in ${this.namespace}.${IDENTITAET} unbrauchbar (${grund}), der Server startet nicht. Abhilfe: Objekt l\xF6schen und Instanz neu starten, danach alle Apps neu koppeln.`
      );
      return void 0;
    }
    return gespeichert;
  }
  // Eigenes Objekt wie identitaet, aus demselben Grund. Ein unbrauchbares Geheimnis gilt als fehlend und wird neu erzeugt.
  async liesFernzugang() {
    var _a;
    const n = (_a = await this.getObjectAsync(FERNZUGANG)) == null ? void 0 : _a.native;
    if (typeof (n == null ? void 0 : n.adresse) !== "string" || typeof n.geheimnis !== "string") {
      return void 0;
    }
    let geheimnis = "";
    try {
      geheimnis = this.decrypt(n.geheimnis);
    } catch {
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(geheimnis)) {
      this.log.warn(`Geheimnis in ${this.namespace}.${FERNZUGANG} unbrauchbar, wird neu erzeugt`);
      return void 0;
    }
    if (n.adresse && !(0, import_fernzugang.istVermittleradresse)(n.adresse)) {
      this.log.warn(`Adresse in ${this.namespace}.${FERNZUGANG} ung\xFCltig, der Fernzugang bleibt aus`);
      return { adresse: "", geheimnis };
    }
    return { adresse: n.adresse, geheimnis };
  }
  async schreibeFernzugang(e) {
    await this.setObjectAsync(FERNZUGANG, {
      type: "config",
      common: { name: { de: "Fernzugang \xFCber den Vermittler", en: "Remote access via relay" } },
      native: { adresse: e.adresse, geheimnis: this.encrypt(e.geheimnis) }
    });
  }
  onUnload(callback) {
    var _a, _b, _c;
    try {
      this.beendet = true;
      (_a = this.uebersicht) == null ? void 0 : _a.beende();
      void this.setState("info.connection", false, true);
      void this.setState("info.fernzugang", false, true);
      ((_c = (_b = this.server) == null ? void 0 : _b.beende()) != null ? _c : Promise.resolve()).catch((fehler) => this.log.error(`Fehler beim Beenden: ${fehler.message}`)).finally(callback);
    } catch (error) {
      this.log.error(`Fehler beim Beenden: ${error.message}`);
      callback();
    }
  }
}
if (require.main !== module) {
  module.exports = (options) => new MyzelApp(options);
} else {
  (() => new MyzelApp())();
}
//# sourceMappingURL=main.js.map

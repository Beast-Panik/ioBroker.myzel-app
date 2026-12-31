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
var grundriss_exports = {};
__export(grundriss_exports, {
  DRAUSSEN: () => DRAUSSEN,
  GRUNDRISS_SEIT: () => GRUNDRISS_SEIT,
  alsGrundriss: () => alsGrundriss,
  gedreht: () => gedreht,
  planAusDatei: () => planAusDatei,
  planFuer: () => planFuer,
  platz: () => platz,
  raumzuordnung: () => raumzuordnung
});
module.exports = __toCommonJS(grundriss_exports);
var import_adapter_an_app_schema = __toESM(require("../../protokoll/v1/adapter-an-app.schema.json"));
var import_gemeinsam_schema = __toESM(require("../../protokoll/v1/gemeinsam.schema.json"));
var import_schema = require("../basis/schema");
var import_rechte = require("./rechte");
const GRUNDRISS_SEIT = 14;
const DRAUSSEN = "aussen";
const pruefePlan = (0, import_schema.erstellePruefer)({ $ref: `${import_adapter_an_app_schema.default.$id}#/$defs/grundrissplan` }, [import_gemeinsam_schema.default, import_adapter_an_app_schema.default]);
const objekt = (w) => w && typeof w === "object" && !Array.isArray(w) ? w : {};
const liste = (w) => Array.isArray(w) ? w : [];
const zahl = (w) => typeof w === "number" ? Math.round(w * 100) / 100 : w;
const punkt = (w) => liste(w).map(zahl);
const rechteck = (w) => {
  const o = objekt(w);
  return [zahl(o.x), zahl(o.y), zahl(o.breite), zahl(o.hoehe)];
};
function verweise(p) {
  const fehler = [];
  const ids = p.raeume.map((r) => r.id);
  if (new Set(ids).size < ids.length || ids.includes(DRAUSSEN)) {
    fehler.push("/raeume id doppelt oder belegt");
  }
  if (new Set(p.tueren.map((t) => t.id)).size < p.tueren.length) {
    fehler.push("/tueren id doppelt");
  }
  if (p.tueren.some((t) => t.raeume.some((r) => r !== DRAUSSEN && !ids.includes(r)))) {
    fehler.push("/tueren verbindet einen unbekannten Raum");
  }
  return fehler;
}
function geprueft(p) {
  const fehler = pruefePlan(p);
  const alle = fehler.length > 0 ? fehler : verweise(p);
  return alle.length > 0 ? alle.slice(0, 5) : p;
}
function planAusDatei(roh) {
  const d = objekt(roh);
  if (d.version !== 1 || d.einheit !== "m") {
    return ["/ version 1 und einheit m erwartet"];
  }
  const waende = objekt(d.waende);
  return geprueft({
    breite: zahl(d.breite),
    hoehe: zahl(d.hoehe),
    raeume: liste(d.raeume).map((r) => {
      const o = objekt(r);
      return {
        id: o.id,
        name: o.name,
        umriss: liste(o.umriss).map(punkt),
        ort: punkt(o.beschriftung)
      };
    }),
    aussen: liste(waende.aussenkante).map(punkt),
    waende: liste(waende.flaechen).map(rechteck),
    tueren: liste(d.tueren).map((t) => {
      const o = objekt(t);
      return {
        id: o.id,
        raeume: liste(o.verbindet),
        oeffnung: rechteck(o.oeffnung),
        ...o.scharnier !== void 0 && o.blatt_offen !== void 0 && {
          blatt: [punkt(o.scharnier), punkt(o.blatt_offen)]
        }
      };
    }),
    fenster: liste(d.fenster).map((f) => rechteck(objekt(f).oeffnung))
  });
}
const texte = (w) => Object.fromEntries(Object.entries(objekt(w)).filter((e) => typeof e[1] === "string"));
function alsGrundriss(roh) {
  const o = objekt(roh);
  const plan = geprueft(objekt(o.plan));
  return Array.isArray(plan) ? plan : {
    plan,
    raeume: texte(o.raeume),
    stellen: texte(o.stellen),
    profile: liste(o.profile).filter((p) => typeof p === "string"),
    drehung: [1, 2, 3].includes(o.drehung) ? o.drehung : 0
  };
}
function viertel(p) {
  const dreh = ([x, y]) => [zahl(p.hoehe - y), x];
  const drehe = ([x, y, b, h]) => [zahl(p.hoehe - y - h), x, h, b];
  return {
    breite: p.hoehe,
    hoehe: p.breite,
    raeume: p.raeume.map((r) => ({ ...r, umriss: r.umriss.map(dreh), ort: dreh(r.ort) })),
    aussen: p.aussen.map(dreh),
    waende: p.waende.map(drehe),
    tueren: p.tueren.map((t) => ({
      ...t,
      oeffnung: drehe(t.oeffnung),
      ...t.blatt && { blatt: [dreh(t.blatt[0]), dreh(t.blatt[1])] }
    })),
    fenster: p.fenster.map(drehe)
  };
}
function gedreht(g) {
  let plan = g.plan;
  for (let i = 0; i < g.drehung; i++) {
    plan = viertel(plan);
  }
  return plan;
}
const klein = (name) => name.trim().toLocaleLowerCase();
function passend(name, auswahl, namen) {
  const n = klein(name);
  const gleich = auswahl.filter((a) => namen(a).some((x) => klein(x) === n));
  if (gleich.length > 0) {
    return gleich.length === 1 ? gleich[0] : void 0;
  }
  const aehnlich = auswahl.filter(
    (a) => namen(a).some((x) => {
      const [kurz, lang] = [n, klein(x)].sort((p, q) => p.length - q.length);
      return kurz.length >= 3 && lang.startsWith(kurz);
    })
  );
  return aehnlich.length === 1 ? aehnlich[0] : void 0;
}
const EINGANG = /eingang|haust(ü|ue)r|wohnungst(ü|ue)r|front door|entrance/i;
function raumzuordnung(g, katalog) {
  var _a, _b;
  const raeume = katalog.raeume().map((r) => ({ id: r.id, name: (0, import_rechte.text)(r.name, katalog.sprache, r.id) }));
  const zu = /* @__PURE__ */ new Map();
  for (const r of g.plan.raeume) {
    const ziel = (_b = g.raeume[r.id]) != null ? _b : (_a = passend(r.name, raeume, (x) => [x.name])) == null ? void 0 : _a.id;
    if (ziel && raeume.some((x) => x.id === ziel)) {
      zu.set(r.id, ziel);
    }
  }
  return zu;
}
function platz(g, name, katalog) {
  const gewaehlt = Object.hasOwn(g.stellen, name) ? g.stellen[name] : void 0;
  if (gewaehlt !== void 0) {
    const [art, id] = gewaehlt.split(":");
    if (art === "raum" && g.plan.raeume.some((r) => r.id === id)) {
      return { raum: id };
    }
    return art === "tuer" && g.plan.tueren.some((t) => t.id === id) ? { tuer: id } : void 0;
  }
  const nachAussen = g.plan.tueren.filter((t) => t.raeume.includes(DRAUSSEN));
  if (EINGANG.test(name) && nachAussen.length === 1) {
    return { tuer: nachAussen[0].id };
  }
  const zu = raumzuordnung(g, katalog);
  const namen = new Map(katalog.raeume().map((r) => [r.id, (0, import_rechte.text)(r.name, katalog.sprache, r.id)]));
  const raum = passend(name, g.plan.raeume, (r) => {
    var _a, _b;
    return [r.name, (_b = namen.get((_a = zu.get(r.id)) != null ? _a : "")) != null ? _b : r.name];
  });
  return raum && { raum: raum.id };
}
function planFuer(g, profil, katalog) {
  if (!(g == null ? void 0 : g.profile.includes(profil))) {
    return void 0;
  }
  const zu = raumzuordnung(g, katalog);
  const plan = gedreht(g);
  return {
    ...plan,
    raeume: plan.raeume.map((r) => ({ ...r, ...zu.has(r.id) && { raum: zu.get(r.id) } }))
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  DRAUSSEN,
  GRUNDRISS_SEIT,
  alsGrundriss,
  gedreht,
  planAusDatei,
  planFuer,
  platz,
  raumzuordnung
});
//# sourceMappingURL=grundriss.js.map

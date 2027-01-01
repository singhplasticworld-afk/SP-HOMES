"use strict";
var DiscountDates = (() => {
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

  // tests/grouped-date-browser-iter49.ts
  var grouped_date_browser_iter49_exports = {};
  __export(grouped_date_browser_iter49_exports, {
    indiaDate: () => indiaDate,
    ruleStatus: () => ruleStatus
  });

  // lib/discount-v2.ts
  var indiaDate = (at = /* @__PURE__ */ new Date()) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(at);
    const value = (part) => parts.find((x) => x.type === part)?.value || "";
    return `${value("year")}-${value("month")}-${value("day")}`;
  };
  var ruleStatus = (r, today = indiaDate()) => r.status !== "active" ? r.status : today < r.start ? "scheduled" : !r.noExpiry && today > r.end ? "expired" : "active";
  return __toCommonJS(grouped_date_browser_iter49_exports);
})();

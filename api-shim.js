/* ============================================================
   جسر API — يسمح للموقع المستضاف على GitHub Pages بالاتصال
   بسيرفر Google Apps Script الحالي (بدون تغيير أي ملف أصلي).

   يقوم بـ:
   1) تحويل /api/xxx  ->  <APP_URL>?api=/api/xxx
   2) نقل توكن الأمان من الهيدر إلى باراميتر token= (لتجنب preflight)
   3) تحويل PUT/DELETE/PATCH إلى POST مع _method= (لتجنب preflight)
   4) تحويل Content-Type من application/json إلى text/plain (طلب بسيط)
   ============================================================ */
(function () {
  "use strict";

  var APP_URL = "https://script.google.com/macros/s/AKfycbzbBk190jdSWaySH4uQh_ls7lCB7wxho4f5EBAlS21FsU6H9DNzCnb2k2ku5cEk4Edm/exec";

  var originalFetch = window.fetch ? window.fetch.bind(window) : null;
  if (!originalFetch) return;

  function toHeadersObject(headers) {
    var out = {};
    if (!headers) return out;
    if (typeof headers.forEach === "function" && typeof headers.get === "function") {
      headers.forEach(function (value, key) { out[key] = value; });
      return out;
    }
    if (Array.isArray(headers)) {
      headers.forEach(function (pair) { if (pair && pair.length === 2) out[pair[0]] = pair[1]; });
      return out;
    }
    Object.keys(headers).forEach(function (key) { out[key] = headers[key]; });
    return out;
  }

  function getHeaderName(headers, name) {
    var lower = name.toLowerCase();
    var found = null;
    Object.keys(headers).forEach(function (key) {
      if (key.toLowerCase() === lower) found = key;
    });
    return found;
  }

  function rewriteUrl(rawUrl, token) {
    var base = rawUrl;
    var hash = "";
    var hashIndex = base.indexOf("#");
    if (hashIndex !== -1) { hash = base.slice(hashIndex); base = base.slice(0, hashIndex); }
    var query = "";
    var qIndex = base.indexOf("?");
    if (qIndex !== -1) { query = base.slice(qIndex + 1); base = base.slice(0, qIndex); }

    var apiPath = base;
    var apiQuery = "";
    var aqIndex = apiPath.indexOf("?");
    if (aqIndex !== -1) { apiQuery = apiPath.slice(aqIndex + 1); apiPath = apiPath.slice(0, aqIndex); }

    var url = APP_URL + "?api=" + encodeURIComponent(apiPath);
    if (apiQuery) url += "&" + apiQuery;
    if (query) url += "&" + query;
    if (token) url += "&token=" + encodeURIComponent(token);
    return url + hash;
  }

  window.fetch = function (input, init) {
    try {
      var isRequest = typeof Request !== "undefined" && input instanceof Request;
      var url = isRequest ? input.url : String(input);

      // نعيد التوجيه فقط لطلبات /api المحلية؛ طلبات المساعد (رابط Google Apps Script
      // المطلق) تمر كما هي حتى لا نكسر الاتصال بنموذج الذكاء الاصطناعي.
      var parsed = new URL(url, location.href);
      if (parsed.origin !== location.origin || parsed.pathname.indexOf("/api/") !== 0) {
        return originalFetch(input, init);
      }

      var options = init ? Object.assign({}, init) : {};
      if (isRequest && !init) {
        options.method = input.method;
        options.headers = input.headers;
        options.body = input.body;
      }

      var headers = toHeadersObject(options.headers);
      var token = "";
      var authKey = getHeaderName(headers, "authorization");
      if (authKey) {
        token = String(headers[authKey] || "").replace(/^Bearer\s+/i, "").trim();
        delete headers[authKey];
      }

      var originalMethod = String(options.method || "GET").toUpperCase();
      var method = originalMethod;
      var needsMethodOverride = originalMethod !== "GET" && originalMethod !== "HEAD" && originalMethod !== "POST";
      if (needsMethodOverride) method = "POST";

      var ctKey = getHeaderName(headers, "content-type");
      if (options.body && !(typeof FormData !== "undefined" && options.body instanceof FormData)) {
        if (ctKey) delete headers[ctKey];
        headers["Content-Type"] = "text/plain;charset=UTF-8";
      } else if (ctKey) {
        delete headers[ctKey];
      }

      // احتفظ فقط بالهيدرات البسيطة (بدون هيدرات تسبب preflight)
      var safeHeaders = {};
      Object.keys(headers).forEach(function (key) {
        var lower = key.toLowerCase();
        if (lower === "content-type" || lower === "accept" || lower === "accept-language") {
          safeHeaders[key] = headers[key];
        }
      });

      var finalUrl = rewriteUrl(url, token);
      if (needsMethodOverride) {
        finalUrl += (finalUrl.indexOf("?") === -1 ? "?" : "&") + "_method=" + encodeURIComponent(originalMethod);
      }

      options.method = method;
      options.headers = safeHeaders;
      options.mode = options.mode || "cors";
      return originalFetch(finalUrl, options);
    } catch (error) {
      return originalFetch(input, init);
    }
  };
})();

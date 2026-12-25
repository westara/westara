/*
 * Westara first-party audience measurement.
 * Upstream: Umami v3.4.0 tracker (MIT), commit ec0ff50388c264ed8ce46f00967e92f7e71476ae.
 * Source and licence: apps/marketing-web/vendor/umami/v3.4.0/
 * Patched so a pageview carries only the page URL (no query, no hash),
 * referrer, title, and language from <html lang>. A named event also
 * carries its name and {locale, page}. Event data may add two allowlisted
 * fields, never anything else from the caller:
 *   cta  - a token matching ^[a-z0-9_-]{1,32}$, read from extra.cta or
 *          extra.placement (placement is stored as cta). Not for signup_click.
 *   plan - only for cta_click whose stored cta is "plans" (the /plans tier
 *          cards), and only one of free | solo | family. Other placements
 *          (hero, header, ...) never store a plan.
 * signup_click stays {locale, page} only. No query string, hash, id or
 * other URL part is ever sent.
 * When data-performance="true", a performance payload follows the vendor
 * algorithm (LCP, CLS session windows, INP 98th percentile / 40ms) and
 * POSTs type "performance". No display dimensions, no browser-language
 * API, no cookies, no storage writes.
 */
(function westaraAudience(window, document) {
  const script = document.currentScript;
  if (!script) return;

  if (window.navigator?.globalPrivacyControl === true) return;

  const CTA_TOKEN = /^[a-z0-9_-]{1,32}$/;
  const PLAN_VALUES = ["free", "solo", "family"];
  const METRIC_KEYS = ["ttfb", "fcp", "lcp", "cls", "inp", "duration"];

  function attr(name) {
    return script.getAttribute(`data-${name}`);
  }

  const website = attr("website-id") || "";
  const hostUrl = (attr("host-url") || "").replace(/\/$/, "");
  const respectDnt = attr("do-not-track") === "true";
  const excludeSearch = attr("exclude-search") === "true";
  const excludeHash = attr("exclude-hash") === "true";
  const collectPerformance = attr("performance") === "true";
  const domainList = (attr("domains") || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  function doNotTrackOn() {
    const nav = window.navigator || {};
    const flag = window.doNotTrack || nav.doNotTrack || nav.msDoNotTrack;
    return flag === "1" || flag === 1 || flag === "yes";
  }

  if (respectDnt && doNotTrackOn()) return;

  function optedOut() {
    try {
      const marker = window.localStorage.getItem("umami.disabled");
      return marker != null && marker !== "";
    } catch (_err) {
      return false;
    }
  }

  function pageLocale() {
    const lang = String(document.documentElement.lang || "").trim();
    return lang || "en";
  }

  function cleanUrl(raw) {
    if (!raw) return "";
    try {
      const url = new URL(raw, window.location.href);
      if (excludeSearch) url.search = "";
      if (excludeHash) url.hash = "";
      return url.origin + url.pathname;
    } catch (_err) {
      return "";
    }
  }

  function pageUrl() {
    return cleanUrl(window.location.origin + window.location.pathname);
  }

  function allowedHost() {
    if (!domainList.length) return true;
    return domainList.indexOf(window.location.hostname) !== -1;
  }

  function ctaValue(extra) {
    if (!extra || typeof extra !== "object") return "";
    const cta = typeof extra.cta === "string" ? extra.cta : extra.placement;
    if (typeof cta !== "string" || !CTA_TOKEN.test(cta)) return "";
    return cta;
  }

  function planValue(extra) {
    if (!extra || typeof extra !== "object") return "";
    const plan = extra.plan;
    if (typeof plan !== "string" || PLAN_VALUES.indexOf(plan) === -1) return "";
    return plan;
  }

  function eventData(name, extra) {
    const data = {
      locale: pageLocale(),
      page: window.location.pathname || "/",
    };
    let cta = "";
    if (name !== "signup_click") {
      cta = ctaValue(extra);
      if (cta) data.cta = cta;
    }
    if (name === "cta_click" && cta === "plans") {
      const plan = planValue(extra);
      if (plan) data.plan = plan;
    }
    return data;
  }

  function payload(name, extra) {
    const hit = {
      website: website,
      url: pageUrl(),
      referrer: cleanUrl(document.referrer || ""),
      title: document.title || "",
      language: pageLocale(),
    };
    if (name === undefined) return hit;
    hit.name = name;
    hit.data = eventData(name, extra);
    return hit;
  }

  function trackingOff() {
    return (
      window.navigator.globalPrivacyControl === true ||
      !website ||
      !hostUrl ||
      !allowedHost() ||
      optedOut() ||
      (respectDnt && doNotTrackOn())
    );
  }

  function post(type, bodyPayload) {
    if (trackingOff()) return;
    try {
      window.fetch(`${hostUrl}/api/send`, {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: type, payload: bodyPayload }),
      });
    } catch (_err) {
      /* measurement must not break the page */
    }
  }

  function send(name, extra) {
    post("event", payload(name, extra));
  }

  function anchorOf(node) {
    if (!node?.closest) return null;
    return node.closest("a[href]");
  }

  function signUpAnchor(node) {
    const link = anchorOf(node);
    if (!link) return null;
    if (link.getAttribute("data-westara-signup") != null) return link;
    try {
      const url = new URL(link.href, window.location.href);
      if (url.pathname === "/sign-up") return link;
    } catch (_err) {
      return null;
    }
    return null;
  }

  function ctaFrom(link) {
    const raw = link.getAttribute("data-westara-cta");
    if (typeof raw === "string" && CTA_TOKEN.test(raw)) return raw;
    return "signup";
  }

  let perfUrl = pageUrl();
  let perfReferrer = cleanUrl(document.referrer || "");
  let flushPerformance = () => {};

  function initPerformance() {
    let metrics = {};
    let sent = false;
    let timeoutId;
    let initialLoad = true;
    let activationStart = 0;
    let pageStart = 0;
    let clsValue = 0;
    let clsEntries = [];
    let interactions = {};
    let inpObserver;

    function observe(type, callback) {
      try {
        const observer = new window.PerformanceObserver((list) => {
          const entries = list.getEntries();
          for (let index = 0; index < entries.length; index += 1) {
            callback(entries[index]);
          }
        });
        observer.observe({ type: type, buffered: true });
        return observer;
      } catch (_err) {
        return undefined;
      }
    }

    function assignMetric(key, value) {
      if (Number.isFinite(value)) metrics[key] = value;
    }

    observe("navigation", (entry) => {
      activationStart = entry.activationStart || 0;
      assignMetric("ttfb", Math.max(entry.responseStart - activationStart, 0));
    });

    observe("paint", (entry) => {
      if (entry.name === "first-contentful-paint") {
        assignMetric("fcp", Math.max(entry.startTime - activationStart, 0));
      }
    });

    observe("largest-contentful-paint", (entry) => {
      assignMetric("lcp", Math.max(entry.startTime - activationStart, 0));
    });

    observe("layout-shift", (entry) => {
      if (entry.hadRecentInput) return;
      if (!Number.isFinite(entry.value) || !Number.isFinite(entry.startTime)) {
        return;
      }
      const last = clsEntries[clsEntries.length - 1];
      const first = clsEntries[0];
      const lastDuration =
        last && Number.isFinite(last.duration) ? last.duration : 0;
      if (
        last &&
        first &&
        entry.startTime - last.startTime - lastDuration < 1000 &&
        entry.startTime - first.startTime < 5000
      ) {
        clsValue += entry.value;
        clsEntries.push(entry);
      } else {
        clsValue = entry.value;
        clsEntries = [entry];
      }
      if (clsValue > (metrics.cls || 0)) metrics.cls = clsValue;
    });

    function recordInteractions(entries) {
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        if (!entry.interactionId || !Number.isFinite(entry.duration)) continue;
        const existing = interactions[entry.interactionId];
        if (!existing || entry.duration > existing) {
          interactions[entry.interactionId] = entry.duration;
        }
      }
    }

    try {
      inpObserver = new window.PerformanceObserver((list) => {
        recordInteractions(list.getEntries());
      });
      inpObserver.observe({
        type: "event",
        buffered: true,
        durationThreshold: 40,
      });
    } catch (_err) {
      inpObserver = undefined;
    }

    function computeInp() {
      if (inpObserver?.takeRecords) {
        recordInteractions(inpObserver.takeRecords());
      }
      const values = Object.values(interactions).sort(
        (left, right) => right - left,
      );
      if (!values.length) return;
      const p98Index = Math.floor(Math.max(values.length, 10) * 0.02);
      assignMetric("inp", values[Math.min(p98Index, values.length - 1)]);
    }

    function entriesOf(type) {
      try {
        const reading = window.performance;
        if (!reading?.getEntriesByType) return [];
        return reading.getEntriesByType(type) || [];
      } catch (_err) {
        return [];
      }
    }

    function applyFallback() {
      if (!initialLoad) return;
      if (!Number.isFinite(metrics.ttfb)) {
        const navigation = entriesOf("navigation")[0];
        if (navigation) {
          assignMetric(
            "ttfb",
            Math.max(
              navigation.responseStart - (navigation.activationStart || 0),
              0,
            ),
          );
        }
      }
      if (!Number.isFinite(metrics.fcp)) {
        const paints = entriesOf("paint");
        for (let index = 0; index < paints.length; index += 1) {
          const entry = paints[index];
          if (entry.name === "first-contentful-paint") {
            assignMetric("fcp", Math.max(entry.startTime - activationStart, 0));
            break;
          }
        }
      }
      if (!Number.isFinite(metrics.lcp)) {
        const lcpEntries = entriesOf("largest-contentful-paint");
        const lcpEntry = lcpEntries[lcpEntries.length - 1];
        if (lcpEntry) {
          assignMetric(
            "lcp",
            Math.max(lcpEntry.startTime - activationStart, 0),
          );
        }
      }
    }

    function performanceHit() {
      const hit = {
        website: website,
        url: perfUrl,
        referrer: perfReferrer,
        title: document.title || "",
        language: pageLocale(),
      };
      for (let index = 0; index < METRIC_KEYS.length; index += 1) {
        const key = METRIC_KEYS[index];
        if (Number.isFinite(metrics[key])) hit[key] = metrics[key];
      }
      return hit;
    }

    function nowMs() {
      const reading = window.performance;
      if (reading?.now) return reading.now();
      return 0;
    }

    function sendPerformance() {
      if (sent) return;
      applyFallback();
      computeInp();
      assignMetric("duration", Math.round(nowMs() - pageStart));
      sent = true;
      if (timeoutId) window.clearTimeout(timeoutId);
      post("performance", performanceHit());
    }

    function flush() {
      sendPerformance();
      initialLoad = false;
      metrics = {};
      activationStart = 0;
      pageStart = nowMs();
      clsValue = 0;
      clsEntries = [];
      interactions = {};
      sent = false;
      if (timeoutId) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(sendPerformance, 10000);
    }

    pageStart = nowMs();
    timeoutId = window.setTimeout(sendPerformance, 10000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") sendPerformance();
    });
    window.addEventListener("pagehide", sendPerformance);
    return flush;
  }

  let lastPath = window.location.pathname;
  send();

  document.addEventListener(
    "click",
    (event) => {
      const link = signUpAnchor(event.target);
      if (!link) return;
      send("signup_click");
      send("marketing_cta_click", { cta: ctaFrom(link) });
    },
    true,
  );

  function onPathChange() {
    if (window.location.pathname === lastPath) return;
    flushPerformance();
    perfReferrer = perfUrl;
    perfUrl = pageUrl();
    lastPath = window.location.pathname;
    send();
  }

  const pushState = window.history.pushState;
  const replaceState = window.history.replaceState;
  window.history.pushState = (state, title, url) => {
    const result = pushState.call(window.history, state, title, url);
    onPathChange();
    return result;
  };
  window.history.replaceState = (state, title, url) => {
    const result = replaceState.call(window.history, state, title, url);
    onPathChange();
    return result;
  };
  window.addEventListener("popstate", onPathChange);

  if (collectPerformance) {
    try {
      flushPerformance = initPerformance();
    } catch (_err) {
      flushPerformance = () => {};
    }
  }

  window.umami = {
    track(name, data) {
      if (typeof name !== "string" || !name) {
        send();
        return;
      }
      send(name, data);
    },
  };
})(window, document);

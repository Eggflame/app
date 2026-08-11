import { describe, expect, it } from "vitest";
import { classifyRequest } from "./classify.ts";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const CUBOT_UA =
  "Mozilla/5.0 (Linux; Android 8.0.0; CUBOT_P20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

function browserHeaders(userAgent = BROWSER_UA): Headers {
  return new Headers({
    "user-agent": userAgent,
    "sec-fetch-site": "cross-site",
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
  });
}

describe("classifyRequest", () => {
  it("leaves a browser GET unflagged", () => {
    expect(classifyRequest("GET", browserHeaders())).toBeNull();
  });

  it("flags a non-GET method", () => {
    expect(classifyRequest("HEAD", browserHeaders())).toBe("method");
    expect(classifyRequest("POST", browserHeaders())).toBe("method");
  });

  it.each([
    "FooBot/1.0",
    "Mozilla/5.0 (compatible; SpecialAgent-Bots; +https://example.com)",
    "SomeCrawler/2.0",
    "Baiduspider+(+http://www.baidu.com/search/spider.htm)",
    "curl/8.5.0",
    "Wget/1.21.4",
    "python-requests/2.31.0",
    "Python-urllib/3.11",
    "Go-http-client/2.0",
    "libwww-perl/6.72",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "meta-externalagent/1.1",
    "WhatsApp/2.23.20.0",
    "via ggpht.com GoogleImageProxy",
    "Google-Safety",
    "Mozilla/5.0 (Windows NT 6.1; WOW64) BingPreview/1.0b",
    "Barracuda Sentinel (EE)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/119.0.0.0 Safari/537.36",
    "PhantomJS/2.1.1",
  ])("flags the blocklisted user agent %s", (userAgent) => {
    expect(classifyRequest("GET", browserHeaders(userAgent))).toBe("ua");
  });

  it("does not flag the Cubot phone brand as a bot", () => {
    expect(classifyRequest("GET", browserHeaders(CUBOT_UA))).toBeNull();
  });

  it("flags a browser UA without any Sec-Fetch header", () => {
    const headers = new Headers({ "user-agent": BROWSER_UA });
    expect(classifyRequest("GET", headers)).toBe("sec-fetch");
  });

  it("accepts any single Sec-Fetch header as browser evidence", () => {
    const headers = new Headers({
      "user-agent": BROWSER_UA,
      "sec-fetch-mode": "navigate",
    });
    expect(classifyRequest("GET", headers)).toBeNull();
  });

  it("flags a missing user agent by the sec-fetch rule, not the ua rule", () => {
    expect(classifyRequest("GET", new Headers())).toBe("sec-fetch");
  });
});

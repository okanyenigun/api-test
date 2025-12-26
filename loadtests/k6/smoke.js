import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 2,
  duration: "20s",
  thresholds: {
    http_req_failed: ["rate<0.01"],      // <1% errors
    http_req_duration: ["p(95)<250"],    // p95 < 250ms (for this tiny smoke)
  },
};

const BASE_URL = __ENV.BASE_URL || "http://nginx";

export default function () {
  const res1 = http.get(`${BASE_URL}/healthz`);
  check(res1, { "healthz 200": (r) => r.status === 200 });

  const res2 = http.get(`${BASE_URL}/readyz`);
  check(res2, { "readyz 200": (r) => r.status === 200 });

  const res3 = http.get(`${BASE_URL}/catalog`);
  check(res3, {
    "catalog 200": (r) => r.status === 200,
    "catalog has cache field": (r) => {
      try {
        return JSON.parse(r.body).cache !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  sleep(1);
}

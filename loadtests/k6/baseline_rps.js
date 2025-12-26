import http from "k6/http";
import { check, sleep } from "k6";

const RATE = Number(__ENV.RATE || 50);     // iterations per second (≈ RPS)
const DURATION = __ENV.DURATION || "30s";
const WORK_MS = Number(__ENV.WORK_MS || 20);

export const options = {
  scenarios: {
    baseline: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: DURATION,
      preAllocatedVUs: Math.min(Math.max(RATE, 50), 500),
      maxVUs: 1000,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<80"], // For ms=20, 80ms is a reasonable starting SLO
  },
};

const BASE_URL = __ENV.BASE_URL || "http://nginx";

export default function () {
  const res = http.get(`${BASE_URL}/work?ms=${WORK_MS}`);
  check(res, { "work 200": (r) => r.status === 200 });
  sleep(0.001);
}

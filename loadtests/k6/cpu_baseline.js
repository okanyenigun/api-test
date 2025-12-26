import http from "k6/http";
import { check, sleep } from "k6";

const RATE = Number(__ENV.RATE || 50);
const DURATION = __ENV.DURATION || "30s";
const CPU_MS = Number(__ENV.CPU_MS || 10);
const params = { timeout: "5s" };
export const options = {
  scenarios: {
    cpu: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: DURATION,
      preAllocatedVUs: Math.min(Math.max(RATE, 50), 500),
      maxVUs: 2000,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<200"], // for CPU-bound, start looser
  },
};

const BASE_URL = __ENV.BASE_URL || "http://nginx";

export default function () {
  const res = http.get(`${BASE_URL}/cpu?ms=${CPU_MS}`, params);
  check(res, { "cpu 200": (r) => r.status === 200 });
  sleep(0.001);
}

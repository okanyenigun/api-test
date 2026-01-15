import http from "k6/http";
import { check, sleep } from "k6";

// Configuration for HEAVY load testing
const WORK_MS = Number(__ENV.WORK_MS || 50);  // More work per request
const START_RPS = Number(__ENV.START_RPS || 100);
const PEAK_RPS = Number(__ENV.PEAK_RPS || 2000);
const RAMP_DURATION = __ENV.RAMP_DURATION || "10m";
const PLATEAU_DURATION = __ENV.PLATEAU_DURATION || "5m";

export const options = {
  scenarios: {
    stress_test: {
      executor: "ramping-arrival-rate",
      startRate: START_RPS,
      timeUnit: "1s",
      preAllocatedVUs: Math.min(Math.max(PEAK_RPS * 1.5, 500), 2000),
      maxVUs: 5000,
      stages: [
        { duration: RAMP_DURATION, target: PEAK_RPS },
        { duration: PLATEAU_DURATION, target: PEAK_RPS },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],  // Allow 5% errors in stress test
    http_req_duration: [
      "p(50)<100",
      "p(95)<500",
      "p(99)<2000",
    ],
  },
  summaryTrendStats: ["min", "med", "avg", "p(90)", "p(95)", "p(99)", "p(99.9)", "max"],
};

const BASE_URL = __ENV.BASE_URL || "http://nginx";

export default function () {
  const res = http.get(`${BASE_URL}/work?ms=${WORK_MS}`);
  
  check(res, {
    "status is 200": (r) => r.status === 200,
    "response time acceptable": (r) => r.timings.duration < 5000,
  });
  
  sleep(0.01);
}

export function handleSummary(data) {
  const summary = {
    test_type: "stress_test",
    timestamp: new Date().toISOString(),
    configuration: {
      start_rps: START_RPS,
      peak_rps: PEAK_RPS,
      ramp_duration: RAMP_DURATION,
      plateau_duration: PLATEAU_DURATION,
      work_ms: WORK_MS,
    },
    metrics: {
      requests: {
        total: data.metrics.http_reqs.values.count,
        rate: data.metrics.http_reqs.values.rate,
        failed: data.metrics.http_req_failed.values.rate,
      },
      duration: {
        min: data.metrics.http_req_duration.values.min,
        p50: data.metrics.http_req_duration.values.med,
        p95: data.metrics.http_req_duration.values["p(95)"],
        p99: data.metrics.http_req_duration.values["p(99)"],
        p999: data.metrics.http_req_duration.values["p(99.9)"],
        max: data.metrics.http_req_duration.values.max,
        avg: data.metrics.http_req_duration.values.avg,
      },
      vus: {
        max: data.metrics.vus_max.values.max,
      },
    },
    thresholds_passed: Object.keys(data.metrics)
      .filter(key => data.metrics[key].thresholds)
      .every(key => 
        Object.values(data.metrics[key].thresholds).every(t => t.ok)
      ),
  };

  console.log("\n" + "=".repeat(80));
  console.log("🔥 STRESS TEST RESULTS - FINDING YOUR LIMITS");
  console.log("=".repeat(80));
  console.log(`\n🚀 Target: ${START_RPS} → ${PEAK_RPS} RPS`);
  console.log(`   Work per request: ${WORK_MS}ms`);
  console.log(`\n✅ Requests: ${summary.metrics.requests.total.toFixed(0)} total`);
  console.log(`   Actual Rate: ${summary.metrics.requests.rate.toFixed(2)} req/s`);
  console.log(`   Failed: ${(summary.metrics.requests.failed * 100).toFixed(2)}%`);
  console.log(`\n⏱️  Latency Distribution:`);
  console.log(`   p50:  ${summary.metrics.duration.p50.toFixed(2)}ms`);
  console.log(`   p95:  ${summary.metrics.duration.p95.toFixed(2)}ms`);
  console.log(`   p99:  ${summary.metrics.duration.p99.toFixed(2)}ms`);
  console.log(`   p999: ${summary.metrics.duration.p999.toFixed(2)}ms`);
  console.log(`   max:  ${summary.metrics.duration.max.toFixed(2)}ms`);
  console.log(`\n👥 Peak VUs: ${summary.metrics.vus.max}`);
  
  const rateGap = PEAK_RPS - summary.metrics.requests.rate;
  const achievedPercent = (summary.metrics.requests.rate / PEAK_RPS * 100).toFixed(1);
  
  console.log(`\n📊 Throughput Analysis:`);
  console.log(`   Target: ${PEAK_RPS} RPS`);
  console.log(`   Achieved: ${summary.metrics.requests.rate.toFixed(2)} RPS (${achievedPercent}%)`);
  
  if (rateGap > PEAK_RPS * 0.1) {
    console.log(`   ⚠️  System couldn't reach target! Gap: ${rateGap.toFixed(0)} RPS`);
    console.log(`   🔥 SYSTEM IS SATURATED - You found the limit!`);
  } else {
    console.log(`   ✅ System reached target throughput`);
    console.log(`   💪 System can handle more! Try increasing PEAK_RPS`);
  }
  
  console.log(`\n${summary.thresholds_passed ? "✅ Thresholds PASSED" : "❌ Thresholds FAILED (expected in stress test)"}`);
  
  console.log("\n" + "=".repeat(80));
  console.log("🔍 BREAKING POINT ANALYSIS");
  console.log("=".repeat(80));
  
  if (summary.metrics.duration.p95 < 200) {
    console.log("\n✅ System handling load well (p95 < 200ms)");
    console.log("   → Try even higher RPS!");
  } else if (summary.metrics.duration.p95 < 500) {
    console.log("\n⚠️  System under stress (p95 200-500ms)");
    console.log("   → Approaching limits");
  } else {
    console.log("\n🔥 System saturated (p95 > 500ms)");
    console.log("   → You found the breaking point!");
  }
  
  if (summary.metrics.requests.failed > 0.01) {
    console.log(`\n🚨 Error rate: ${(summary.metrics.requests.failed * 100).toFixed(2)}%`);
    console.log("   → System is dropping requests");
  }
  
  console.log("\n💡 Next Steps:");
  if (achievedPercent < 90) {
    console.log("   ✅ You found the saturation point!");
    console.log(`   📊 Max throughput: ~${summary.metrics.requests.rate.toFixed(0)} RPS`);
    console.log("   🔧 Check Grafana to see which resource hit limits");
  } else if (summary.metrics.duration.p95 > 500) {
    console.log("   ✅ System can't keep up with load");
    console.log(`   📊 Safe capacity: ~${(summary.metrics.requests.rate * 0.7).toFixed(0)} RPS`);
  } else {
    console.log(`   🚀 System handled ${PEAK_RPS} RPS! Try higher load.`);
    console.log(`   💪 Suggestion: Test ${PEAK_RPS * 1.5} RPS or increase WORK_MS`);
  }
  
  console.log("\n" + "=".repeat(80) + "\n");

  return {
    stdout: "",
    "stress-test-summary.json": JSON.stringify(summary, null, 2),
  };
}

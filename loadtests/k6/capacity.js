import http from "k6/http";
import { check, sleep } from "k6";

// Configuration - TRUE CAPACITY TEST: Push until breaking point
const WORK_MS = Number(__ENV.WORK_MS || 50);
const RAMP_DURATION = __ENV.RAMP_DURATION || "8m";   // Longer ramp to find the knee
const PLATEAU_DURATION = __ENV.PLATEAU_DURATION || "2m"; // Hold at peak to confirm saturation
const START_RPS = Number(__ENV.START_RPS || 500);  // Start low to see healthy state
const PEAK_RPS = Number(__ENV.PEAK_RPS || 10000);  // Push way beyond expected capacity to find limits

export const options = {
  scenarios: {
    baseline_capacity: {
      executor: "ramping-arrival-rate",
      startRate: START_RPS,
      timeUnit: "1s",
      preAllocatedVUs: 15000,  // Significantly increased to eliminate VU bottleneck
      maxVUs: 30000,  // Tripled to ensure k6 is NOT the limiting factor
      stages: [
        // Continuous ramp up to find where the system breaks
        { duration: RAMP_DURATION, target: PEAK_RPS },
        // Hold at peak to observe saturation behavior
        { duration: PLATEAU_DURATION, target: PEAK_RPS },
      ],
    },
  },
  thresholds: {
    // Relaxed thresholds - we WANT to see the system break to find capacity
    http_req_failed: ["rate<0.10"],  // Allow up to 10% errors to see degradation
    
    // Latency thresholds - we expect these to fail as we push beyond capacity
    http_req_duration: [
      "p(50)<500",   // Allow degradation
      "p(95)<10000", // Very high - we want to see the cliff, not stop before it
      "p(99)<15000", // Very high - capture the breaking point
    ],
    
    // Custom metrics to track saturation
    http_reqs: [`rate>${START_RPS * 0.5}`],  // Ensure we're processing requests
  },
  summaryTrendStats: ["min", "med", "avg", "p(90)", "p(95)", "p(99)", "p(99.9)", "max"],
};

const BASE_URL = __ENV.BASE_URL || "http://nginx";

export default function () {
  const res = http.get(`${BASE_URL}/work?ms=${WORK_MS}`);
  
  check(res, {
    "status is 200": (r) => r.status === 200,
    "response time acceptable": (r) => r.timings.duration < 1000,
  });
  
  // Minimal sleep to allow high throughput
  sleep(0.01);
}

export function handleSummary(data) {
  const summary = {
    test_type: "baseline_capacity",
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
  console.log("📊 BASELINE CAPACITY TEST RESULTS");
  console.log("=".repeat(80));
  console.log(`\n🎯 Target: ${START_RPS} → ${PEAK_RPS} RPS over ${RAMP_DURATION}`);
  console.log(`   (Intentionally pushing beyond capacity to find breaking point)`);
  console.log(`\n✅ Requests: ${summary.metrics.requests.total.toFixed(0)} total`);
  console.log(`   Rate: ${summary.metrics.requests.rate.toFixed(2)} req/s`);
  console.log(`   Failed: ${(summary.metrics.requests.failed * 100).toFixed(2)}%`);
  console.log(`\n⏱️  Latency Distribution:`);
  console.log(`   p50: ${summary.metrics.duration.p50.toFixed(2)}ms`);
  console.log(`   p95: ${summary.metrics.duration.p95.toFixed(2)}ms`);
  console.log(`   p99: ${summary.metrics.duration.p99.toFixed(2)}ms`);
  console.log(`   max: ${summary.metrics.duration.max.toFixed(2)}ms`);
  console.log(`\n👥 Peak VUs: ${summary.metrics.vus.max}`);
  console.log(`\n${summary.thresholds_passed ? "✅ All thresholds PASSED" : "❌ Some thresholds FAILED"}`);
  console.log("\n" + "=".repeat(80));
  
  // Capacity analysis - determine actual system capacity
  console.log("\n💡 Capacity Analysis:");
  
  const actualRPS = summary.metrics.requests.rate;
  const p95 = summary.metrics.duration.p95;
  const p99 = summary.metrics.duration.p99;
  const errorRate = summary.metrics.requests.failed;
  
  // Determine capacity tier based on latency and errors
  if (p95 < 100 && errorRate < 0.001) {
    console.log(`   ✅ System is healthy at ${actualRPS.toFixed(0)} RPS`);
    console.log(`   💡 Capacity NOT reached - system can handle more load`);
  } else if (p95 < 200 && errorRate < 0.01) {
    console.log(`   ⚠️  System approaching limits at ${actualRPS.toFixed(0)} RPS`);
    console.log(`   💡 Near capacity - p95 latency rising but acceptable`);
  } else if (p95 < 1000 && errorRate < 0.05) {
    console.log(`   ❌ System degraded at ${actualRPS.toFixed(0)} RPS`);
    console.log(`   📊 CAPACITY REACHED: ~${actualRPS.toFixed(0)} RPS`);
    console.log(`   🔴 Latency exceeds acceptable thresholds`);
  } else {
    console.log(`   ❌ System saturated at ${actualRPS.toFixed(0)} RPS`);
    console.log(`   📊 CAPACITY EXCEEDED: Actual capacity is below ${actualRPS.toFixed(0)} RPS`);
    console.log(`   🔴 High latency (p95: ${p95.toFixed(0)}ms) or errors (${(errorRate * 100).toFixed(2)}%)`);
  }
  
  console.log(`\n📈 Throughput Analysis:`);
  if (actualRPS < PEAK_RPS * 0.7) {
    console.log(`   🔴 Achieved only ${(actualRPS / PEAK_RPS * 100).toFixed(1)}% of target RPS`);
    console.log(`   ⚠️  System capacity: ~${actualRPS.toFixed(0)} RPS`);
  } else if (actualRPS < PEAK_RPS * 0.9) {
    console.log(`   ⚠️  Achieved ${(actualRPS / PEAK_RPS * 100).toFixed(1)}% of target RPS`);
    console.log(`   💡 System capacity: ~${actualRPS.toFixed(0)} RPS`);
  } else {
    console.log(`   ✅ Achieved ${(actualRPS / PEAK_RPS * 100).toFixed(1)}% of target RPS`);
    console.log(`   💡 System can likely handle more - increase PEAK_RPS`);
  }
  
  if (errorRate > 0.001) {
    console.log(`\n⚠️  Error Rate: ${(errorRate * 100).toFixed(2)}%`);
    if (errorRate > 0.01) {
      console.log(`   🔴 Significant errors - capacity exceeded`);
    } else {
      console.log(`   ⚠️  Some errors appearing - near capacity`);
    }
  } else {
    console.log(`\n✅ Error Rate: ${(errorRate * 100).toFixed(3)}% - Excellent`);
  }
  
  console.log("\n" + "=".repeat(80) + "\n");

  return {
    stdout: "",
    "baseline-summary.json": JSON.stringify(summary, null, 2),
  };
}

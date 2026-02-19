import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend, Rate } from "k6/metrics";

// ============================================================================
// STRESS TEST - Push the system beyond its breaking point
// ============================================================================
// Purpose: Understand how the system behaves when pushed too far
// Questions this test answers:
// 1. At what traffic level does the system become unstable?
// 2. Does latency degrade gradually or suddenly?
// 3. Do services fail with clear errors or chaotic timeouts?
// 4. Does the system recover automatically when load drops?
// 5. What manual intervention might be needed?
// ============================================================================

// ============================================================================
// PARAMETRIC CONFIGURATION
// Adjust these to find the right stress levels for your infrastructure
// ============================================================================

// WORKLOAD PARAMETERS
const WORK_MS = Number(__ENV.WORK_MS || 50);  // Workload per request
const ENDPOINT = __ENV.ENDPOINT || "/work";   // Which endpoint to stress (/work, /cpu, /catalog)

// TRAFFIC PARAMETERS - Experiment with these!
const BASELINE_RPS = Number(__ENV.BASELINE_RPS || 100);    // Known healthy rate
const STRESS_RPS = Number(__ENV.STRESS_RPS || 5000);       // Push beyond capacity
const BREAKING_RPS = Number(__ENV.BREAKING_RPS || 10000);  // Expected breaking point

// TIMING PARAMETERS - Control test phases
const WARMUP_DURATION = __ENV.WARMUP_DURATION || "30s";        // Warm up at baseline
const RAMP_UP_DURATION = __ENV.RAMP_UP_DURATION || "3m";       // Gradual increase to stress
const STRESS_DURATION = __ENV.STRESS_DURATION || "2m";         // Hold at stress level
const SPIKE_DURATION = __ENV.SPIKE_DURATION || "1m";           // Push to breaking point
const RECOVERY_DURATION = __ENV.RECOVERY_DURATION || "2m";     // Drop back to baseline

// K6 PARAMETERS
const PRE_ALLOCATED_VUS = Number(__ENV.PRE_ALLOCATED_VUS || 5000);
const MAX_VUS = Number(__ENV.MAX_VUS || 15000);

// ============================================================================
// TEST SCENARIOS
// ============================================================================

export const options = {
  scenarios: {
    stress_test: {
      executor: "ramping-arrival-rate",
      startRate: BASELINE_RPS,
      timeUnit: "1s",
      preAllocatedVUs: PRE_ALLOCATED_VUS,
      maxVUs: MAX_VUS,
      stages: [
        // Phase 1: Warmup - Establish baseline behavior
        { duration: WARMUP_DURATION, target: BASELINE_RPS },
        
        // Phase 2: Ramp Up - Gradually increase to stress level
        { duration: RAMP_UP_DURATION, target: STRESS_RPS },
        
        // Phase 3: Stress Hold - Maintain stress to observe sustained behavior
        { duration: STRESS_DURATION, target: STRESS_RPS },
        
        // Phase 4: Breaking Point Spike - Push to breaking point
        { duration: SPIKE_DURATION, target: BREAKING_RPS },
        
        // Phase 5: Recovery - Drop back to baseline
        { duration: RECOVERY_DURATION, target: BASELINE_RPS },
      ],
    },
  },
  
  // Intentionally relaxed thresholds - we WANT to see the system break
  thresholds: {
    // Error rate tracking
    http_req_failed: ["rate<0.25"],  // Allow 25% errors to observe failure modes
    
    // Latency tracking - expect these to fail at breaking point
    http_req_duration: [
      "p(50)<2000",   // Allow significant degradation
      "p(95)<10000",  // Very high - capture the breaking point
      "p(99)<20000",  // Very high - see complete failure mode
    ],
    
    // Custom metrics
    "error_5xx": ["rate<0.30"],           // Track server errors
    "error_timeout": ["rate<0.20"],       // Track timeouts vs clean errors
    "latency_degradation": ["avg<5000"],  // Average latency threshold
  },
  
  // Detailed statistics for analysis
  summaryTrendStats: ["min", "med", "avg", "p(90)", "p(95)", "p(99)", "p(99.9)", "max"],
};

// ============================================================================
// CUSTOM METRICS
// ============================================================================

const error5xx = new Rate("error_5xx");
const errorTimeout = new Rate("error_timeout");
const latencyDegradation = new Trend("latency_degradation");

// ============================================================================
// TEST EXECUTION
// ============================================================================

const BASE_URL = __ENV.BASE_URL || "http://nginx";
const REQUEST_TIMEOUT = __ENV.REQUEST_TIMEOUT || "30s";

export default function () {
  const url = ENDPOINT === "/work" 
    ? `${BASE_URL}/work?ms=${WORK_MS}`
    : ENDPOINT === "/cpu"
    ? `${BASE_URL}/cpu?ms=${WORK_MS}`
    : ENDPOINT === "/catalog"
    ? `${BASE_URL}/catalog`
    : `${BASE_URL}${ENDPOINT}`;
  
  const params = {
    timeout: REQUEST_TIMEOUT,
    tags: { endpoint: ENDPOINT },
  };
  
  const res = http.get(url, params);
  
  // Track success/failure
  const success = check(res, {
    "status is 2xx": (r) => r.status >= 200 && r.status < 300,
    "has valid response": (r) => r.body && r.body.length > 0,
    "latency under 1s": (r) => r.timings.duration < 1000,
    "latency under 5s": (r) => r.timings.duration < 5000,
  });
  
  // Custom error tracking
  error5xx.add(res.status >= 500 && res.status < 600);
  errorTimeout.add(res.error_code === 1050); // Request timeout
  latencyDegradation.add(res.timings.duration);
  
  // Minimal sleep to allow high throughput
  sleep(0.01);
}

// ============================================================================
// SUMMARY REPORT
// ============================================================================

export function handleSummary(data) {
  const summary = {
    test_type: "stress_test",
    timestamp: new Date().toISOString(),
    
    configuration: {
      endpoint: ENDPOINT,
      work_ms: WORK_MS,
      traffic: {
        baseline_rps: BASELINE_RPS,
        stress_rps: STRESS_RPS,
        breaking_rps: BREAKING_RPS,
      },
      timing: {
        warmup: WARMUP_DURATION,
        ramp_up: RAMP_UP_DURATION,
        stress: STRESS_DURATION,
        spike: SPIKE_DURATION,
        recovery: RECOVERY_DURATION,
      },
    },
    
    results: {
      requests: {
        total: data.metrics.http_reqs.values.count,
        rate: data.metrics.http_reqs.values.rate,
        failed_rate: (data.metrics.http_req_failed.values.rate * 100).toFixed(2) + "%",
      },
      
      latency: {
        min: data.metrics.http_req_duration.values.min.toFixed(2) + "ms",
        p50: data.metrics.http_req_duration.values.med.toFixed(2) + "ms",
        p95: data.metrics.http_req_duration.values["p(95)"].toFixed(2) + "ms",
        p99: data.metrics.http_req_duration.values["p(99)"].toFixed(2) + "ms",
        p99_9: data.metrics.http_req_duration.values["p(99.9)"].toFixed(2) + "ms",
        max: data.metrics.http_req_duration.values.max.toFixed(2) + "ms",
        avg: data.metrics.http_req_duration.values.avg.toFixed(2) + "ms",
      },
      
      errors: {
        "5xx_rate": (data.metrics.error_5xx.values.rate * 100).toFixed(2) + "%",
        "timeout_rate": (data.metrics.error_timeout.values.rate * 100).toFixed(2) + "%",
        total_error_rate: (data.metrics.http_req_failed.values.rate * 100).toFixed(2) + "%",
      },
      
      resources: {
        max_vus_used: data.metrics.vus_max.values.max,
        vus_allocated: PRE_ALLOCATED_VUS,
      },
    },
    
    analysis: generateAnalysis(data),
  };

  // Console output
  console.log("\n" + "=".repeat(100));
  console.log("🔥 STRESS TEST RESULTS - System Breaking Point Analysis");
  console.log("=".repeat(100));
  
  console.log("\n📋 TEST CONFIGURATION:");
  console.log(`   Endpoint: ${ENDPOINT} (${WORK_MS}ms work)`);
  console.log(`   Traffic Pattern: ${BASELINE_RPS} → ${STRESS_RPS} → ${BREAKING_RPS} → ${BASELINE_RPS} RPS`);
  console.log(`   Test Duration: ${getTestDuration()}`);
  
  console.log("\n📊 PERFORMANCE METRICS:");
  console.log(`   Total Requests: ${summary.results.requests.total.toFixed(0)}`);
  console.log(`   Avg Rate: ${summary.results.requests.rate.toFixed(2)} req/s`);
  console.log(`   Failed: ${summary.results.requests.failed_rate}`);
  
  console.log("\n⏱️  LATENCY DISTRIBUTION:");
  console.log(`   Min:    ${summary.results.latency.min}`);
  console.log(`   P50:    ${summary.results.latency.p50}`);
  console.log(`   P95:    ${summary.results.latency.p95}`);
  console.log(`   P99:    ${summary.results.latency.p99}`);
  console.log(`   P99.9:  ${summary.results.latency.p99_9}`);
  console.log(`   Max:    ${summary.results.latency.max}`);
  console.log(`   Avg:    ${summary.results.latency.avg}`);
  
  console.log("\n❌ ERROR ANALYSIS:");
  console.log(`   5xx Errors: ${summary.results.errors["5xx_rate"]}`);
  console.log(`   Timeouts:   ${summary.results.errors.timeout_rate}`);
  console.log(`   Total:      ${summary.results.errors.total_error_rate}`);
  
  console.log("\n💡 ANALYSIS:");
  summary.analysis.forEach(point => console.log(`   ${point}`));
  
  console.log("\n" + "=".repeat(100));
  
  return {
    "stdout": JSON.stringify(summary, null, 2),
  };
}

// ============================================================================
// ANALYSIS HELPERS
// ============================================================================

function getTestDuration() {
  const phases = [
    WARMUP_DURATION,
    RAMP_UP_DURATION,
    STRESS_DURATION,
    SPIKE_DURATION,
    RECOVERY_DURATION,
  ];
  return phases.join(" + ");
}

function generateAnalysis(data) {
  const analysis = [];
  
  const errorRate = data.metrics.http_req_failed.values.rate * 100;
  const p95 = data.metrics.http_req_duration.values["p(95)"];
  const p99 = data.metrics.http_req_duration.values["p(99)"];
  const avg = data.metrics.http_req_duration.values.avg;
  const error5xxRate = data.metrics.error_5xx.values.rate * 100;
  const timeoutRate = data.metrics.error_timeout.values.rate * 100;
  
  // Breaking point analysis
  if (errorRate > 25) {
    analysis.push("🔴 BREAKING POINT REACHED: System is experiencing significant failures");
  } else if (errorRate > 10) {
    analysis.push("🟡 STRESS THRESHOLD: System is under heavy stress but partially functional");
  } else if (errorRate > 5) {
    analysis.push("🟠 CAPACITY WARNING: System approaching stress limits");
  } else {
    analysis.push("🟢 SYSTEM STABLE: Current load is within capacity");
  }
  
  // Latency degradation analysis
  if (p99 > 10000) {
    analysis.push("🔴 SEVERE LATENCY DEGRADATION: P99 > 10s indicates severe queuing/saturation");
  } else if (p95 > 5000) {
    analysis.push("🟡 SIGNIFICANT LATENCY DEGRADATION: P95 > 5s indicates system struggling");
  } else if (p95 > 1000) {
    analysis.push("🟠 MODERATE LATENCY DEGRADATION: P95 > 1s indicates increased load");
  } else {
    analysis.push("🟢 LATENCY HEALTHY: Response times within acceptable ranges");
  }
  
  // Failure mode analysis
  if (timeoutRate > error5xxRate && timeoutRate > 10) {
    analysis.push("⚠️  FAILURE MODE: Predominantly timeouts (chaotic failure, not clean errors)");
  } else if (error5xxRate > 10) {
    analysis.push("ℹ️  FAILURE MODE: Predominantly 5xx errors (controlled failure with error responses)");
  }
  
  // Recovery recommendation
  if (errorRate > 15 || p99 > 15000) {
    analysis.push("🔧 RECOMMENDATION: Reduce STRESS_RPS/BREAKING_RPS parameters for smoother stress curve");
  }
  
  if (data.metrics.vus_max.values.max >= MAX_VUS * 0.9) {
    analysis.push("⚠️  VU SATURATION: k6 reaching VU limits - increase MAX_VUS if needed");
  }
  
  return analysis;
}

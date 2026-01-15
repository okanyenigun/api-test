# Grafana Dashboard Setup Guide

## Step 1: Add Prometheus Data Source

1. Open Grafana at http://localhost:3000
2. Login with:
   - Username: `admin`
   - Password: `admin`

3. Go to **☰** (menu) → **Connections** → **Data sources**
4. Click **"Add data source"**
5. Select **"Prometheus"**
6. Configure:
   - **Name**: `prometheus` (must match exactly)
   - **URL**: `http://prometheus:9090`
7. Click **"Save & Test"** - you should see "Successfully queried the Prometheus API."

## Step 2: Import the Dashboard

### Option A: Import via UI (Recommended)

1. Go to **☰** (menu) → **Dashboards**
2. Click **"New"** → **"Import"**
3. Click **"Upload dashboard JSON file"**
4. Select the file: `observability/grafana/dashboards/load-test-dashboard.json`
5. On the import screen:
   - Prometheus data source should auto-select `prometheus`
   - Click **"Import"**

### Option B: Copy-Paste JSON

1. Go to **☰** (menu) → **Dashboards**
2. Click **"New"** → **"Import"**
3. Copy the contents of `observability/grafana/dashboards/load-test-dashboard.json`
4. Paste into the "Import via dashboard JSON model" text box
5. Click **"Load"**
6. Select Prometheus data source: `prometheus`
7. Click **"Import"**

## Step 3: View During Load Test

1. Import the dashboard using steps above
2. Run a load test: `./run_test.sh baseline`
3. Open the dashboard in Grafana
4. Watch real-time metrics as the test runs

The dashboard will automatically refresh every 5 seconds.

## Dashboard Features

### Top Row - Key Metrics (Current Values)
- **RPS**: Current requests per second
  - Green: < 4000 RPS (healthy)
  - Yellow: 4000-5000 RPS (approaching capacity)
  - Red: > 5000 RPS (near/at capacity)
  
- **Error Rate**: Percentage of failed requests
  - Green: < 1%
  - Yellow: 1-5%
  - Red: > 5%
  
- **P95 Latency**: 95th percentile response time
  - Green: < 200ms (healthy)
  - Yellow: 200ms-1s (degrading)
  - Red: > 1s (saturated)
  
- **Total Requests**: Cumulative request count

### Request Rate Graph
Shows RPS over time with breakdown:
- Total RPS (all requests)
- Success rate (2xx responses)
- Error rate (5xx responses)

**What to look for:**
- Steady increase during ramp phase
- Plateau when target RPS is reached
- Gap between total and success = errors

### Latency Percentiles Graph
Shows p50, p95, and p99 latency over time:
- **p50** (green): Median - typical user experience
- **p95** (orange): 95% of users faster than this
- **p99** (red): Worst 1% of users

**What to look for:**
- Low and flat = healthy system
- Gradual rise = approaching capacity
- Steep climb = saturation point
- p95/p99 diverging from p50 = queue buildup

### Status Code Breakdown
Stacked area chart showing request rates by HTTP status code.

**What to look for:**
- All 200s = healthy
- 500s appearing = system errors
- 502/503/504 = upstream failures

### Average Duration
Mean request duration over time.

**What to look for:**
- Should stay close to work time (50ms) when healthy
- Rising average = system slowing down

## Understanding the Metrics During Test

### Healthy System (0-4000 RPS)
- RPS: Steadily increasing
- P95 latency: < 200ms, relatively flat
- Error rate: 0%
- Graph: All lines smooth and predictable

### Approaching Capacity (4000-5000 RPS)
- RPS: Still increasing but slowing
- P95 latency: 200-500ms, starting to climb
- Error rate: Still 0-1%
- Graph: Latency line starting to curve upward

### At Capacity (5000-6100 RPS)
- RPS: Plateaus despite higher target
- P95 latency: 500ms-3000ms+, steep climb
- Error rate: May see occasional errors
- Graph: Latency divergence (p99 >> p95 >> p50)

### Beyond Capacity (> 6100 RPS)
- RPS: Cannot increase further
- P95 latency: > 3000ms, vertical line
- Error rate: Rising rapidly
- Graph: Chaos - high variance, unpredictable

## Tips for Analysis

1. **Compare Before/After**: Run baseline test, make changes, run again, compare graphs
2. **Zoom In**: Click and drag on any graph to zoom to a specific time range
3. **Export Data**: Use the share button to export dashboard snapshots
4. **Create Alerts**: Click on any panel → "Edit" → "Alert" to set up alerting rules

## Troubleshooting

### "No data" in panels
- Verify Prometheus data source is configured correctly
- Check Prometheus is scraping the API: http://localhost:9090/targets
- Ensure API metrics endpoint is working: http://localhost:8000/metrics
- Wait 5-10 seconds for first data points to appear

### Wrong metrics showing
- Ensure the data source UID is `prometheus` (lowercase)
- Re-import the dashboard if you renamed the data source

### Dashboard not updating
- Check refresh rate (top right): should be "5s"
- Verify time range (top right): should be "Last 15 minutes" or "Last 5 minutes"
- Click refresh button manually to force update

## Next Steps

1. **Customize**: Edit panels to add more metrics or change thresholds
2. **Save**: Star the dashboard for quick access
3. **Share**: Export as JSON or create shareable links
4. **Alert**: Set up alerts for critical thresholds (p95 > 200ms, RPS > 5000, etc.)

## Useful Prometheus Queries

Add these as new panels if needed:

```promql
# CPU usage
rate(process_cpu_seconds_total[1m])

# Memory usage
process_resident_memory_bytes

# Request rate by endpoint
rate(http_requests_total[1m]) by (handler)

# Error percentage
sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])) * 100
```

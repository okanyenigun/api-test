#!/bin/bash

# ==============================================================================
# Stress Test Runner
# ==============================================================================
# This script helps run stress tests with various presets and configurations
# Usage: ./run_stress_test.sh [preset] [options]
# ==============================================================================

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default values
NETWORK="api-load-testing-demo_default"
SCRIPTS_DIR="$(pwd)/loadtests/k6"
K6_IMAGE="grafana/k6:latest"

# ==============================================================================
# Presets
# ==============================================================================

preset_quick() {
    echo -e "${BLUE}Running QUICK stress test (fast iteration)${NC}"
    BASELINE_RPS=50
    STRESS_RPS=500
    BREAKING_RPS=1000
    WORK_MS=20
    WARMUP_DURATION="15s"
    RAMP_UP_DURATION="1m"
    STRESS_DURATION="1m"
    SPIKE_DURATION="30s"
    RECOVERY_DURATION="1m"
}

preset_conservative() {
    echo -e "${BLUE}Running CONSERVATIVE stress test (safe exploration)${NC}"
    BASELINE_RPS=100
    STRESS_RPS=1000
    BREAKING_RPS=2000
    WORK_MS=50
    WARMUP_DURATION="30s"
    RAMP_UP_DURATION="2m"
    STRESS_DURATION="2m"
    SPIKE_DURATION="1m"
    RECOVERY_DURATION="2m"
}

preset_moderate() {
    echo -e "${BLUE}Running MODERATE stress test (default)${NC}"
    BASELINE_RPS=100
    STRESS_RPS=3000
    BREAKING_RPS=6000
    WORK_MS=50
    WARMUP_DURATION="30s"
    RAMP_UP_DURATION="3m"
    STRESS_DURATION="2m"
    SPIKE_DURATION="1m"
    RECOVERY_DURATION="2m"
}

preset_aggressive() {
    echo -e "${YELLOW}Running AGGRESSIVE stress test (push hard)${NC}"
    BASELINE_RPS=500
    STRESS_RPS=10000
    BREAKING_RPS=25000
    WORK_MS=50
    WARMUP_DURATION="30s"
    RAMP_UP_DURATION="5m"
    STRESS_DURATION="3m"
    SPIKE_DURATION="3m"
    RECOVERY_DURATION="3m"
    PRE_ALLOCATED_VUS=10000
    MAX_VUS=30000
}

preset_cpu() {
    echo -e "${BLUE}Running CPU stress test${NC}"
    BASELINE_RPS=100
    STRESS_RPS=1000
    BREAKING_RPS=2000
    WORK_MS=10
    ENDPOINT="/cpu"
    WARMUP_DURATION="30s"
    RAMP_UP_DURATION="3m"
    STRESS_DURATION="2m"
    SPIKE_DURATION="1m"
    RECOVERY_DURATION="2m"
}

preset_cache() {
    echo -e "${BLUE}Running CACHE stress test${NC}"
    BASELINE_RPS=200
    STRESS_RPS=5000
    BREAKING_RPS=10000
    WORK_MS=0
    ENDPOINT="/catalog"
    WARMUP_DURATION="30s"
    RAMP_UP_DURATION="3m"
    STRESS_DURATION="2m"
    SPIKE_DURATION="1m"
    RECOVERY_DURATION="2m"
}

preset_soak() {
    echo -e "${YELLOW}Running LONG SOAK stress test (production-like)${NC}"
    BASELINE_RPS=500
    STRESS_RPS=3000
    BREAKING_RPS=5000
    WORK_MS=30
    WARMUP_DURATION="2m"
    RAMP_UP_DURATION="5m"
    STRESS_DURATION="10m"
    SPIKE_DURATION="3m"
    RECOVERY_DURATION="5m"
}

# ==============================================================================
# Usage
# ==============================================================================

show_usage() {
    cat << EOF
${GREEN}Stress Test Runner${NC}

${BLUE}Usage:${NC}
  ./run_stress_test.sh [preset] [options]

${BLUE}Presets:${NC}
  quick         Fast iteration test (4 min) - Good for initial exploration
  conservative  Safe exploration (7.5 min) - Finding rough breaking points
  moderate      Default balanced test (8.5 min) - Standard stress testing
  aggressive    Push hard (12.5 min) - Finding absolute limits
  cpu           CPU-bound test (8.5 min) - Stress CPU processing
  cache         Cache test (8.5 min) - Stress cache layer
  soak          Long soak test (25 min) - Production-like sustained load
  custom        Use environment variables for full control

${BLUE}Options:${NC}
  --network NAME        Docker network name (default: api-load-testing-demo_default)
  --output FILE         Save k6 output to file
  --help               Show this help message

${BLUE}Environment Variables (for custom preset):${NC}
  BASELINE_RPS         Starting RPS (default: 100)
  STRESS_RPS           Stress level RPS (default: 5000)
  BREAKING_RPS         Breaking point RPS (default: 10000)
  WORK_MS              Work duration per request (default: 50)
  ENDPOINT             Endpoint to test (default: /work)
  WARMUP_DURATION      Warmup phase (default: 30s)
  RAMP_UP_DURATION     Ramp up phase (default: 3m)
  STRESS_DURATION      Stress hold phase (default: 2m)
  SPIKE_DURATION       Breaking spike phase (default: 1m)
  RECOVERY_DURATION    Recovery phase (default: 2m)

${BLUE}Examples:${NC}
  # Quick test for fast feedback
  ./run_stress_test.sh quick

  # Conservative test to find breaking point safely
  ./run_stress_test.sh conservative

  # CPU stress test
  ./run_stress_test.sh cpu

  # Custom test using environment variables
  STRESS_RPS=2000 BREAKING_RPS=4000 ./run_stress_test.sh custom

  # Save output to file
  ./run_stress_test.sh moderate --output results.json

${BLUE}Tips:${NC}
  1. Start with 'quick' or 'conservative' to find rough breaking points
  2. Use 'moderate' or 'aggressive' once you know the range
  3. Use 'soak' to test sustained load and recovery
  4. Monitor with: docker stats demo_api (in another terminal)

EOF
}

# ==============================================================================
# Main
# ==============================================================================

# Parse arguments
PRESET="moderate"
OUTPUT_FILE=""

while [[ $# -gt 0 ]]; do
    case $1 in
        quick|conservative|moderate|aggressive|cpu|cache|soak|custom)
            PRESET=$1
            shift
            ;;
        --network)
            NETWORK="$2"
            shift 2
            ;;
        --output)
            OUTPUT_FILE="$2"
            shift 2
            ;;
        --help|-h)
            show_usage
            exit 0
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            show_usage
            exit 1
            ;;
    esac
done

# Apply preset
case $PRESET in
    quick)
        preset_quick
        ;;
    conservative)
        preset_conservative
        ;;
    moderate)
        preset_moderate
        ;;
    aggressive)
        preset_aggressive
        ;;
    cpu)
        preset_cpu
        ;;
    cache)
        preset_cache
        ;;
    soak)
        preset_soak
        ;;
    custom)
        echo -e "${BLUE}Running CUSTOM stress test${NC}"
        # Use environment variables or defaults
        BASELINE_RPS=${BASELINE_RPS:-100}
        STRESS_RPS=${STRESS_RPS:-5000}
        BREAKING_RPS=${BREAKING_RPS:-10000}
        WORK_MS=${WORK_MS:-50}
        WARMUP_DURATION=${WARMUP_DURATION:-"30s"}
        RAMP_UP_DURATION=${RAMP_UP_DURATION:-"3m"}
        STRESS_DURATION=${STRESS_DURATION:-"2m"}
        SPIKE_DURATION=${SPIKE_DURATION:-"1m"}
        RECOVERY_DURATION=${RECOVERY_DURATION:-"2m"}
        ;;
esac

# Set defaults for optional params
ENDPOINT=${ENDPOINT:-"/work"}

# ==============================================================================
# Pre-flight checks
# ==============================================================================

echo -e "\n${BLUE}=== Pre-flight Checks ===${NC}"

# Check if docker is running
if ! docker ps > /dev/null 2>&1; then
    echo -e "${RED}Error: Docker is not running${NC}"
    exit 1
fi
echo -e "${GREEN}✓${NC} Docker is running"

# Check if API is running
if ! docker ps | grep -q demo_api; then
    echo -e "${YELLOW}Warning: demo_api container is not running${NC}"
    echo -e "Start it with: docker-compose up -d"
    read -p "Continue anyway? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        exit 1
    fi
else
    echo -e "${GREEN}✓${NC} API container is running"
fi

# Check if k6 scripts exist
if [ ! -f "$SCRIPTS_DIR/stress.js" ]; then
    echo -e "${RED}Error: stress.js not found at $SCRIPTS_DIR/stress.js${NC}"
    exit 1
fi
echo -e "${GREEN}✓${NC} Test script found"

# ==============================================================================
# Display configuration
# ==============================================================================

echo -e "\n${BLUE}=== Test Configuration ===${NC}"
echo -e "Preset:           ${GREEN}$PRESET${NC}"
echo -e "Endpoint:         $ENDPOINT"
echo -e "Work per request: ${WORK_MS}ms"
echo -e ""
echo -e "${BLUE}Traffic Pattern:${NC}"
echo -e "  Baseline:       ${BASELINE_RPS} RPS"
echo -e "  Stress:         ${STRESS_RPS} RPS"
echo -e "  Breaking:       ${BREAKING_RPS} RPS"
echo -e ""
echo -e "${BLUE}Test Phases:${NC}"
echo -e "  1. Warmup:      $WARMUP_DURATION"
echo -e "  2. Ramp Up:     $RAMP_UP_DURATION"
echo -e "  3. Stress:      $STRESS_DURATION"
echo -e "  4. Spike:       $SPIKE_DURATION"
echo -e "  5. Recovery:    $RECOVERY_DURATION"
echo -e ""

# Calculate approximate total time
TOTAL_TIME="~10 minutes" # rough estimate
echo -e "Estimated duration: ${YELLOW}$TOTAL_TIME${NC}"

# ==============================================================================
# Run the test
# ==============================================================================

echo -e "\n${BLUE}=== Starting Stress Test ===${NC}"
echo -e "${YELLOW}Watch system metrics in another terminal:${NC}"
echo -e "  docker stats demo_api"
echo -e "  docker logs -f demo_api"
echo -e ""

# Build docker command
DOCKER_CMD="docker run --rm \
  --network=$NETWORK \
  -v $SCRIPTS_DIR:/scripts \
  -e BASE_URL=http://nginx \
  -e BASELINE_RPS=$BASELINE_RPS \
  -e STRESS_RPS=$STRESS_RPS \
  -e BREAKING_RPS=$BREAKING_RPS \
  -e WORK_MS=$WORK_MS \
  -e ENDPOINT=$ENDPOINT \
  -e WARMUP_DURATION=$WARMUP_DURATION \
  -e RAMP_UP_DURATION=$RAMP_UP_DURATION \
  -e STRESS_DURATION=$STRESS_DURATION \
  -e SPIKE_DURATION=$SPIKE_DURATION \
  -e RECOVERY_DURATION=$RECOVERY_DURATION \
  $K6_IMAGE run /scripts/stress.js"

# Add output file if specified
if [ -n "$OUTPUT_FILE" ]; then
    DOCKER_CMD="$DOCKER_CMD --out json=$OUTPUT_FILE"
fi

# Execute
echo -e "${GREEN}Executing k6...${NC}\n"
eval $DOCKER_CMD

# ==============================================================================
# Post-test summary
# ==============================================================================

echo -e "\n${BLUE}=== Test Complete ===${NC}"
echo -e "${GREEN}✓${NC} Stress test finished"

if [ -n "$OUTPUT_FILE" ]; then
    echo -e "Results saved to: ${YELLOW}$OUTPUT_FILE${NC}"
fi

echo -e "\n${BLUE}Next Steps:${NC}"
echo -e "1. Review the analysis output above"
echo -e "2. Check system metrics (CPU, memory, connections)"
echo -e "3. Adjust parameters based on findings:"
echo -e "   - If error rate < 5%: Increase STRESS_RPS and BREAKING_RPS"
echo -e "   - If error rate > 25%: Decrease STRESS_RPS and BREAKING_RPS"
echo -e "   - If latency spikes suddenly: You found a hard limit (good!)"
echo -e "4. Run again with adjusted parameters to narrow down breaking point"
echo -e ""
echo -e "See ${YELLOW}loadtests/k6/STRESS_TEST_GUIDE.md${NC} for detailed guidance"

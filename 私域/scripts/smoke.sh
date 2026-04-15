#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3100}"
BASE_URL="${BASE_URL:-http://127.0.0.1:${PORT}}"
LOG_FILE="${LOG_FILE:-/tmp/private-agg-smoke.log}"

AUTH_MODE="${AUTH_MODE:-required}"
OPERATOR_TOKEN="${OPERATOR_TOKEN:-dev-operator-token}"
MERCHANT_TOKEN="${MERCHANT_TOKEN:-dev-merchant-token}"
INTERNAL_TOKEN="${INTERNAL_TOKEN:-dev-internal-token}"
MERCHANT_SCOPE_ID="${MERCHANT_SCOPE_ID:-1}"
MERCHANT_SCOPE_NAME="${MERCHANT_SCOPE_NAME:-A Mobile}"
PUBLIC_TRACK_RATE_LIMIT_MAX="${PUBLIC_TRACK_RATE_LIMIT_MAX:-5}"
PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS="${PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS:-60000}"
AD_CLICK_IP_WINDOW_SECONDS="${AD_CLICK_IP_WINDOW_SECONDS:-600}"
AD_CLICK_IP_MAX="${AD_CLICK_IP_MAX:-1}"

server_pid=""

cleanup() {
  if [[ -n "${server_pid}" ]]; then
    kill "${server_pid}" >/dev/null 2>&1 || true
    wait "${server_pid}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

json_field() {
  local payload="$1"
  local path="$2"
  printf "%s" "${payload}" | node -e '
const path = String(process.argv[1] || "").split(".").filter(Boolean);
let raw = "";
process.stdin.on("data", (chunk) => {
  raw += chunk;
});
process.stdin.on("end", () => {
  const parsed = raw ? JSON.parse(raw) : {};
  let current = parsed;
  for (const key of path) {
    if (current === null || current === undefined) {
      process.exit(2);
    }
    current = current[key];
  }
  if (current === undefined) {
    process.exit(2);
  }
  if (typeof current === "object") {
    process.stdout.write(JSON.stringify(current));
    return;
  }
  process.stdout.write(String(current));
});
' "${path}"
}

assert_eq() {
  local actual="$1"
  local expected="$2"
  local message="$3"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "FAIL: ${message} (expected=${expected}, actual=${actual})"
    exit 1
  fi
  echo "PASS: ${message}"
}

assert_contains() {
  local haystack="$1"
  local needle="$2"
  local message="$3"
  if [[ "${haystack}" != *"${needle}"* ]]; then
    echo "FAIL: ${message} (missing=${needle})"
    exit 1
  fi
  echo "PASS: ${message}"
}

assert_not_contains() {
  local haystack="$1"
  local needle="$2"
  local message="$3"
  if [[ "${haystack}" == *"${needle}"* ]]; then
    echo "FAIL: ${message} (unexpected=${needle})"
    exit 1
  fi
  echo "PASS: ${message}"
}

echo "Starting API server on ${BASE_URL}"
(
  cd "${ROOT_DIR}" && \
    AUTH_MODE="${AUTH_MODE}" \
    OPERATOR_TOKEN="${OPERATOR_TOKEN}" \
    MERCHANT_TOKEN="${MERCHANT_TOKEN}" \
    INTERNAL_TOKEN="${INTERNAL_TOKEN}" \
    MERCHANT_SCOPE_ID="${MERCHANT_SCOPE_ID}" \
    MERCHANT_SCOPE_NAME="${MERCHANT_SCOPE_NAME}" \
    PUBLIC_TRACK_RATE_LIMIT_MAX="${PUBLIC_TRACK_RATE_LIMIT_MAX}" \
    PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS="${PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS}" \
    AD_CLICK_IP_WINDOW_SECONDS="${AD_CLICK_IP_WINDOW_SECONDS}" \
    AD_CLICK_IP_MAX="${AD_CLICK_IP_MAX}" \
    HOST="127.0.0.1" \
    PORT="${PORT}" \
    node apps/api/src/server.js >"${LOG_FILE}" 2>&1
) &
server_pid="$!"

for _ in {1..30}; do
  if curl -sS "${BASE_URL}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.3
done

health="$(curl -sS "${BASE_URL}/health")"
assert_eq "$(json_field "${health}" "code")" "OK" "health endpoint"

whoami_public="$(curl -sS "${BASE_URL}/api/auth/whoami")"
assert_eq "$(json_field "${whoami_public}" "code")" "OK" "whoami endpoint works"
assert_not_contains "${whoami_public}" "default_tokens" "whoami does not leak token plaintext"
assert_eq "$(json_field "${whoami_public}" "data.config.token_config.operator_tokens_count")" "1" "whoami returns token config counters"

unauth_overview="$(curl -sS "${BASE_URL}/api/ad/overview")"
assert_eq "$(json_field "${unauth_overview}" "code")" "AUTH_REQUIRED" "overview requires auth"

unauth_sources="$(curl -sS "${BASE_URL}/api/source/connectors")"
assert_eq "$(json_field "${unauth_sources}" "code")" "AUTH_REQUIRED" "source connectors require operator auth"

unauth_discover="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover" \
  -H "content-type: application/json" \
  -d '{"website_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${unauth_discover}" "code")" "AUTH_REQUIRED" "source discover requires operator auth"

unauth_discover_create="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create" \
  -H "content-type: application/json" \
  -d '{"website_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${unauth_discover_create}" "code")" "AUTH_REQUIRED" "source discover-create requires operator auth"

unauth_discover_create_batch="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create/batch" \
  -H "content-type: application/json" \
  -d '{"urls_text":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${unauth_discover_create_batch}" "code")" "AUTH_REQUIRED" "source discover-create batch requires operator auth"

unauth_discover_create_batch_async="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create/batch/async" \
  -H "content-type: application/json" \
  -d '{"urls_text":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${unauth_discover_create_batch_async}" "code")" "AUTH_REQUIRED" "source discover-create batch async requires operator auth"

unauth_discover_create_batch_job="$(curl -sS "${BASE_URL}/api/source/connectors/discover-create/batch/jobs/00000000-0000-0000-0000-000000000000")"
assert_eq "$(json_field "${unauth_discover_create_batch_job}" "code")" "AUTH_REQUIRED" "source batch job status requires operator auth"

sources_without_db="$(curl -sS -H "authorization: Bearer ${OPERATOR_TOKEN}" "${BASE_URL}/api/source/connectors")"
assert_eq "$(json_field "${sources_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source connectors need database"

discover_create_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"website_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${discover_create_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source discover-create needs database"

discover_create_batch_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create/batch" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"urls_text":"'"${BASE_URL}"'/feeds/demo-product-1.html\n'"${BASE_URL}"'/feeds/demo-product-2.html"}')"
assert_eq "$(json_field "${discover_create_batch_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source discover-create batch needs database"

discover_create_batch_async_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover-create/batch/async" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"urls_text":"'"${BASE_URL}"'/feeds/demo-product-1.html\n'"${BASE_URL}"'/feeds/demo-product-2.html"}')"
assert_eq "$(json_field "${discover_create_batch_async_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source discover-create batch async needs database"

discover_create_batch_job_without_db="$(curl -sS -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  "${BASE_URL}/api/source/connectors/discover-create/batch/jobs/00000000-0000-0000-0000-000000000000")"
assert_eq "$(json_field "${discover_create_batch_job_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source batch job status needs database"

sync_due_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/sync-due" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"limit":10}')"
assert_eq "$(json_field "${sync_due_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source due sync needs database"

unauth_source_status="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/1/status/paused")"
assert_eq "$(json_field "${unauth_source_status}" "code")" "AUTH_REQUIRED" "source status update requires auth"

source_status_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/1/status/paused" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}")"
assert_eq "$(json_field "${source_status_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source status update needs database"

source_delete_without_db="$(curl -sS -X DELETE "${BASE_URL}/api/source/connectors/1" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}")"
assert_eq "$(json_field "${source_delete_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source delete needs database"

validate_json_feed="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"validate-json-feed","website_domain":"shop-a.com","website_name":"Shop A","merchant_name":"A Mobile","source_type":"json_feed","feed_url":"'"${BASE_URL}"'/feeds/demo-shop-a.json"}')"
assert_eq "$(json_field "${validate_json_feed}" "code")" "OK" "source validate(json_feed) works"

validate_invalid_scheme="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"validate-invalid-scheme","website_domain":"bad.example.com","website_name":"Bad","merchant_name":"Bad","source_type":"json_feed","feed_url":"file:///tmp/feed.json"}')"
assert_eq "$(json_field "${validate_invalid_scheme}" "code")" "INVALID_FEED_URL" "source validate rejects non-http(s) feed url"

validate_jsonld_page="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"validate-jsonld-page","website_domain":"demo.example.com","website_name":"Demo Site","merchant_name":"Demo Merchant","source_type":"jsonld_page","feed_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${validate_jsonld_page}" "code")" "OK" "source validate(jsonld_page) works"

validate_html_listing="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"validate-html-listing","website_domain":"demo.example.com","website_name":"Demo Site","merchant_name":"Demo Merchant","source_type":"html_listing","feed_url":"'"${BASE_URL}"'/feeds/demo-listing.html","source_options":{"max_items":2}}')"
assert_eq "$(json_field "${validate_html_listing}" "code")" "OK" "source validate(html_listing) works"
assert_eq "$(json_field "${validate_html_listing}" "data.preview.records_count")" "2" "source validate(html_listing) respects max_items"

discover_jsonld_page="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"website_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}')"
assert_eq "$(json_field "${discover_jsonld_page}" "code")" "OK" "source discover works"
assert_eq "$(json_field "${discover_jsonld_page}" "data.discover.recommended.source_type")" "jsonld_page" "source discover picks jsonld_page"

discover_html_listing="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/discover" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"website_url":"'"${BASE_URL}"'/feeds/demo-listing.html"}')"
assert_eq "$(json_field "${discover_html_listing}" "code")" "OK" "source discover(html listing) works"
assert_eq "$(json_field "${discover_html_listing}" "data.discover.recommended.source_type")" "html_listing" "source discover picks html_listing"

validate_sitemap_jsonld="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"validate-sitemap-jsonld","website_domain":"demo.example.com","website_name":"Demo Site","merchant_name":"Demo Merchant","source_type":"sitemap_jsonld","feed_url":"'"${BASE_URL}"'/feeds/demo-sitemap.xml","source_options":{"max_urls":2}}')"
assert_eq "$(json_field "${validate_sitemap_jsonld}" "code")" "OK" "source validate(sitemap_jsonld) works"

batch_validate="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/batch/validate" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"format":"json","records":[{"name":"batch-shop-a","website_domain":"shop-a.com","website_name":"Shop A","merchant_name":"A Mobile","source_type":"json_feed","feed_url":"'"${BASE_URL}"'/feeds/demo-shop-a.json"},{"name":"batch-demo-jsonld","website_domain":"demo.example.com","website_name":"Demo Site","merchant_name":"Demo Merchant","source_type":"jsonld_page","feed_url":"'"${BASE_URL}"'/feeds/demo-product-1.html"}]}' )"
assert_eq "$(json_field "${batch_validate}" "code")" "OK" "source batch validate works"
assert_eq "$(json_field "${batch_validate}" "data.summary.valid")" "2" "source batch validate returns valid count"

batch_create_without_db="$(curl -sS -X POST "${BASE_URL}/api/source/connectors/batch/create" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"format":"csv","records_text":"name,website_domain,source_type,feed_url\nbatch-shop-a,shop-a.com,json_feed,'"${BASE_URL}"'/feeds/demo-shop-a.json"}')"
assert_eq "$(json_field "${batch_create_without_db}" "code")" "DATABASE_NOT_CONFIGURED" "source batch create needs database"

public_serve="$(curl -sS "${BASE_URL}/api/ad/public/serve?slot_code=SEARCH_NATIVE_1&query=iphone")"
assert_eq "$(json_field "${public_serve}" "code")" "OK" "public serve endpoint works without auth"
assert_eq "$(json_field "${public_serve}" "data.filled")" "true" "public serve returns an ad"

rate_limit_hit=""
for _ in {1..6}; do
  public_serve_loop="$(curl -sS "${BASE_URL}/api/ad/public/serve?slot_code=SEARCH_NATIVE_1&query=iphone")"
  rate_limit_hit="$(json_field "${public_serve_loop}" "code")"
  if [[ "${rate_limit_hit}" == "RATE_LIMITED" ]]; then
    break
  fi
done
assert_eq "${rate_limit_hit}" "RATE_LIMITED" "public serve rate limit works"

public_request_id="$(json_field "${public_serve}" "data.request_id")"
public_slot_id="$(json_field "${public_serve}" "data.slot.id")"
public_campaign_id="$(json_field "${public_serve}" "data.ad.campaign_id")"
public_creative_id="$(json_field "${public_serve}" "data.ad.creative_id")"
public_estimated_cost="$(json_field "${public_serve}" "data.ad.estimated_cost")"
public_bid="$(json_field "${public_serve}" "data.ad.bid")"
public_pricing_model="$(json_field "${public_serve}" "data.ad.pricing_model")"

public_impression="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/impression" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"${public_request_id}\",\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_estimated\":${public_estimated_cost},\"context\":{\"source\":\"smoke\"}}")"
assert_eq "$(json_field "${public_impression}" "code")" "OK" "public impression tracking works"

public_impression_id="$(json_field "${public_impression}" "data.impression.impression_id")"
public_impression_dup="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/impression" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"${public_request_id}\",\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_estimated\":${public_estimated_cost},\"context\":{\"source\":\"smoke\"}}")"
assert_eq "$(json_field "${public_impression_dup}" "code")" "OK" "public duplicate impression returns success"
assert_eq "$(json_field "${public_impression_dup}" "data.impression.impression_id")" "${public_impression_id}" "public duplicate impression deduplicated"
assert_eq "$(json_field "${public_impression_dup}" "data.impression.deduplicated")" "true" "public duplicate impression marks deduplicated"

public_cost_final=0
if [[ "${public_pricing_model}" == "CPC" ]]; then
  public_cost_final="${public_bid}"
fi
public_click_missing_imp="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/click" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"${public_request_id}\",\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_final\":${public_cost_final},\"valid_flag\":true}")"
assert_eq "$(json_field "${public_click_missing_imp}" "code")" "INVALID_IMPRESSION_ID" "public click requires impression_id"

public_click_mismatch="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/click" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"smoke-mismatch-request\",\"impression_id\":${public_impression_id},\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_final\":${public_cost_final},\"valid_flag\":true}")"
assert_eq "$(json_field "${public_click_mismatch}" "code")" "OK" "public mismatch click accepted for anti-fraud record"
assert_eq "$(json_field "${public_click_mismatch}" "data.click.valid_flag")" "false" "public mismatch click marked invalid"
assert_eq "$(json_field "${public_click_mismatch}" "data.click.invalid_reason")" "IMPRESSION_MISMATCH" "public mismatch click reason returned"

public_click="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/click" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"${public_request_id}\",\"impression_id\":${public_impression_id},\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_final\":${public_cost_final},\"valid_flag\":true}")"
assert_eq "$(json_field "${public_click}" "code")" "OK" "public click tracking works"

public_impression_rate="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/impression" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"smoke-click-rate-2\",\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_estimated\":${public_estimated_cost},\"context\":{\"source\":\"smoke-rate\"}}")"
assert_eq "$(json_field "${public_impression_rate}" "code")" "OK" "public second impression for click-rate check works"
public_impression_rate_id="$(json_field "${public_impression_rate}" "data.impression.impression_id")"
public_click_rate="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/click" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"smoke-click-rate-2\",\"impression_id\":${public_impression_rate_id},\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_final\":${public_cost_final},\"valid_flag\":true}")"
assert_eq "$(json_field "${public_click_rate}" "code")" "OK" "public second click response works"
assert_eq "$(json_field "${public_click_rate}" "data.click.valid_flag")" "false" "public second click marked invalid by rate guard"
assert_eq "$(json_field "${public_click_rate}" "data.click.invalid_reason")" "IP_CLICK_RATE_EXCEEDED" "public second click rate guard reason returned"

public_click_dup="$(curl -sS -X POST "${BASE_URL}/api/ad/public/track/click" \
  -H "content-type: application/json" \
  -d "{\"request_id\":\"${public_request_id}\",\"impression_id\":${public_impression_id},\"slot_id\":${public_slot_id},\"campaign_id\":${public_campaign_id},\"creative_id\":${public_creative_id},\"cost_final\":${public_cost_final},\"valid_flag\":true}")"
assert_eq "$(json_field "${public_click_dup}" "code")" "OK" "public duplicate click returns success"
assert_eq "$(json_field "${public_click_dup}" "data.click.click_id")" "$(json_field "${public_click}" "data.click.click_id")" "public duplicate click deduplicated"
assert_eq "$(json_field "${public_click_dup}" "data.click.deduplicated")" "true" "public duplicate click marks deduplicated"

merchant_campaigns="$(curl -sS -H "authorization: Bearer ${MERCHANT_TOKEN}" "${BASE_URL}/api/ad/campaigns")"
assert_eq "$(json_field "${merchant_campaigns}" "code")" "OK" "merchant can list campaigns"
assert_contains "${merchant_campaigns}" "\"merchant_id\":1" "merchant sees own merchant_id=1"

merchant_cross_campaign_create="$(curl -sS -X POST "${BASE_URL}/api/ad/campaigns" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"merchant_name":"B Digital","name":"cross-merchant-test","objective":"traffic","pricing_model":"CPC","bid":1.8,"budget_daily":100,"budget_total":1000,"status":"draft"}')"
assert_eq "$(json_field "${merchant_cross_campaign_create}" "code")" "PERMISSION_DENIED" "merchant cannot create campaign for other merchant"

merchant_campaign_create="$(curl -sS -X POST "${BASE_URL}/api/ad/campaigns" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"name":"merchant-own-campaign","objective":"traffic","pricing_model":"CPC","bid":2.1,"budget_daily":120,"budget_total":1000,"status":"draft"}')"
assert_eq "$(json_field "${merchant_campaign_create}" "code")" "OK" "merchant can create own campaign"
assert_contains "${merchant_campaign_create}" "\"merchant_id\":1" "merchant-created campaign pinned to scope merchant"

merchant_create_slot="$(curl -sS -X POST "${BASE_URL}/api/ad/slots" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"code":"SEARCH_NATIVE_99","page":"search","position":"result-99","pricing_model":"CPC","floor_price":1.0,"status":"active"}')"
assert_eq "$(json_field "${merchant_create_slot}" "code")" "AUTH_FORBIDDEN" "merchant cannot create ad slot"

operator_create_slot="$(curl -sS -X POST "${BASE_URL}/api/ad/slots" \
  -H "authorization: Bearer ${OPERATOR_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"code":"SEARCH_NATIVE_99","page":"search","position":"result-99","pricing_model":"CPC","floor_price":1.0,"status":"active"}')"
assert_eq "$(json_field "${operator_create_slot}" "code")" "OK" "operator can create ad slot"

merchant_forbidden_creative="$(curl -sS -X POST "${BASE_URL}/api/ad/creatives" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"campaign_id":2,"title":"forbidden creative","type":"image","asset_url":"https://img.example.com/x.jpg","landing_url":"https://shop-b.com/x","audit_status":"pending","status":"active"}')"
assert_eq "$(json_field "${merchant_forbidden_creative}" "code")" "PERMISSION_DENIED" "merchant cannot create creative for other merchant campaign"

merchant_allowed_creative="$(curl -sS -X POST "${BASE_URL}/api/ad/creatives" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"campaign_id":1,"title":"allowed creative","type":"image","asset_url":"https://img.example.com/ok.jpg","landing_url":"https://shop-a.com/ok","audit_status":"pending","status":"active"}')"
assert_eq "$(json_field "${merchant_allowed_creative}" "code")" "OK" "merchant can create creative for own campaign"

merchant_internal_serve="$(curl -sS -X POST "${BASE_URL}/internal/ad/serve" \
  -H "authorization: Bearer ${MERCHANT_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"slot_code":"SEARCH_NATIVE_1","query":"iphone"}')"
assert_eq "$(json_field "${merchant_internal_serve}" "code")" "AUTH_FORBIDDEN" "merchant cannot call internal serve"

internal_serve="$(curl -sS -X POST "${BASE_URL}/internal/ad/serve" \
  -H "authorization: Bearer ${INTERNAL_TOKEN}" \
  -H "content-type: application/json" \
  -d '{"slot_code":"SEARCH_NATIVE_1","query":"iphone"}')"
assert_eq "$(json_field "${internal_serve}" "code")" "OK" "internal token can call serve"

echo "Smoke check passed."

# Private Domain Aggregator

This repository contains an MVP web application for:
- multi-source product search
- same-product clustering (price comparison across websites)
- browser UI for search and quote comparison
- ad-ready architecture groundwork

## Install

```bash
npm install
```

## Run Server

```bash
npm run api:start
```

Server listens on `http://0.0.0.0:3000`.

Open in browser:
- `http://127.0.0.1:3000/`
- `http://127.0.0.1:3000/admin.html` (导入后台)
- `http://127.0.0.1:3000/sources.html` (采集后台)
- `http://127.0.0.1:3000/ads.html` (广告后台)

## Optional Database

If `DATABASE_URL` is set, search and import use PostgreSQL.
If not set, search falls back to in-memory sample data.

```bash
export DATABASE_URL="postgres://user:pass@localhost:5432/private_agg"
# Optional
export DATABASE_SSL=false
```

## Auth and Roles

Management APIs require auth token unless `AUTH_MODE=off`.

```bash
# optional | required | off
export AUTH_MODE=optional
export OPERATOR_TOKEN=dev-operator-token
export MERCHANT_TOKEN=dev-merchant-token
export INTERNAL_TOKEN=dev-internal-token
# Optional: multi token list for operator/internal
# export OPERATOR_TOKENS="op-token-a,op-token-b"
# export INTERNAL_TOKENS="internal-token-a,internal-token-b"
# Optional: multi merchant token mapping (JSON)
# export MERCHANT_TOKENS_JSON='[
#   {"token":"merchant-a-token","merchant_id":1,"merchant_name":"A Mobile"},
#   {"token":"merchant-b-token","merchant_id":2,"merchant_name":"B Digital"}
# ]'
# merchant role data scope
export MERCHANT_SCOPE_ID=1
export MERCHANT_SCOPE_NAME="A Mobile"
# public ad endpoint rate limit (per IP, per route)
export PUBLIC_TRACK_RATE_LIMIT_MAX=120
export PUBLIC_TRACK_RATE_LIMIT_WINDOW_MS=60000
# shared limiter backend mode: auto|on|off (auto/on use DB when DATABASE_URL set and migration 0009 applied)
export PUBLIC_TRACK_RATE_LIMIT_SHARED=auto
# async source batch job controls
export SOURCE_BATCH_JOB_MAX=200
export SOURCE_BATCH_JOB_MAX_CONCURRENT=3
export SOURCE_BATCH_JOB_TTL_MS=86400000
# optional: spoof browser-like headers for better source fetch compatibility
# export SOURCE_FETCH_USER_AGENT="Mozilla/5.0 ..."
# export SOURCE_FETCH_ACCEPT_LANGUAGE="zh-CN,zh;q=0.9,en;q=0.8"
# click anti-fraud (per IP hash window)
export AD_CLICK_IP_WINDOW_SECONDS=60
export AD_CLICK_IP_MAX=8
```

Role usage:
- `operator`: import, campaign/slot/creative/slot-target management, creative audit, internal serve/track
- `merchant`: merchant-scoped campaign/creative/slot-target management (cannot create slot, cannot creative-audit, cannot internal serve/track)
- `internal`: internal serve/track only
- `/ads.html` and `/admin.html` now adapt UI by current role (hide/disable unauthorized operations).
- `/ads.html` includes a role capability board that clearly shows which operations are enabled for the current token.

Auth helper endpoint:
- `GET /api/auth/whoami`
  - returns auth mode/role and token config counts only (never returns token plaintext)

## API Endpoints

- `GET /health`
- `GET /api/search?query=iphone&sort=relevance&page=1&page_size=20`
- `GET /api/ad/public/serve?slot_code=SEARCH_NATIVE_1&query=iphone`
- `POST /api/ad/public/track/impression`
- `POST /api/ad/public/track/click`
- `POST /api/import/products`
- `GET /api/source/connectors`
- `POST /api/source/connectors`
- `POST /api/source/connectors/validate`
- `POST /api/source/connectors/discover`
- `POST /api/source/connectors/discover-create`
- `POST /api/source/connectors/discover-create/batch`
- `POST /api/source/connectors/discover-create/batch/async`
- `GET /api/source/connectors/discover-create/batch/jobs/{job_id}`
- `POST /api/source/connectors/batch/validate`
- `POST /api/source/connectors/batch/create`
- `POST /api/source/connectors/{id}/status/{active|paused}`
- `DELETE /api/source/connectors/{id}`
- `POST /api/source/connectors/{id}/sync`
- `POST /api/source/connectors/sync-all`
- `POST /api/source/connectors/sync-due`
- `GET /api/ad/overview`
- `GET /api/ad/campaigns`
- `POST /api/ad/campaigns`
- `POST /api/ad/campaigns/{id}/start`
- `POST /api/ad/campaigns/{id}/pause`
- `GET /api/ad/trends?days=7`
- `GET /api/ad/slots`
- `POST /api/ad/slots`
- `GET /api/ad/creatives`
- `POST /api/ad/creatives`
- `GET /api/ad/slot-targets`
- `POST /api/ad/slot-targets`
- `POST /api/ad/creatives/{id}/audit/{pending|approved|rejected}`
- `POST /internal/ad/serve`
- `POST /internal/ad/track/impression`
- `POST /internal/ad/track/click`

Permission notes:
- `POST /api/ad/slots` is operator-only.
- merchant role is restricted by `MERCHANT_SCOPE_ID` / `MERCHANT_SCOPE_NAME` and only sees/changes its own ad data.
- public search page ad slot calls `GET /api/ad/public/serve` and public track endpoints (no token) for user-side sponsored display.
- public serve/track endpoints include in-memory rate limiting (per IP + route window) and event deduplication by request/event key.
- public click tracking requires `impression_id`; click-impression mismatch or abnormal click rate are marked invalid and not billed.

`sort` supports:
- `relevance` (default)
- `price_asc`

## Search Response Shape

Each result is a product cluster and includes:
- `min_price`
- `max_price`
- `sources_count`
- `offers[]` where each offer includes source website, price, stock, updated time, and jump link

## Database Migration

Initial schema is in:
- `db/migrations/0001_init.sql`
- `db/migrations/0002_ads.sql`
- `db/migrations/0003_ads_creatives.sql`
- `db/migrations/0004_ad_slot_targets.sql`
- `db/migrations/0005_ad_delivery_events.sql`
- `db/migrations/0006_ingestion_sources.sql`
- `db/migrations/0007_ingestion_source_options.sql`
- `db/migrations/0008_ad_event_idempotency.sql`
- `db/migrations/0009_public_rate_limit_counters.sql`
- `db/migrations/0010_source_batch_jobs.sql`

It includes:
- source websites, merchants, products, offers
- same-product clusters and cluster mapping
- price history table
- ad slots, campaigns, campaign daily stats
- ad creatives
- ad slot targeting mapping
- ad impression/click delivery events
- source connector registry for automatic feed pulling

### Run migration manually

```bash
psql "$DATABASE_URL" -f db/migrations/0001_init.sql
psql "$DATABASE_URL" -f db/migrations/0002_ads.sql
psql "$DATABASE_URL" -f db/migrations/0003_ads_creatives.sql
psql "$DATABASE_URL" -f db/migrations/0004_ad_slot_targets.sql
psql "$DATABASE_URL" -f db/migrations/0005_ad_delivery_events.sql
psql "$DATABASE_URL" -f db/migrations/0006_ingestion_sources.sql
psql "$DATABASE_URL" -f db/migrations/0007_ingestion_source_options.sql
psql "$DATABASE_URL" -f db/migrations/0008_ad_event_idempotency.sql
psql "$DATABASE_URL" -f db/migrations/0009_public_rate_limit_counters.sql
psql "$DATABASE_URL" -f db/migrations/0010_source_batch_jobs.sql
```

## Auto Source Sync (No Manual JSON Pasting)

Use `/sources.html` to register merchants' feed URLs and trigger sync.
It also supports batch onboarding from JSON/CSV text for cold-start source initialization.
You can input a website homepage URL and auto-discover a recommended connector config, then one-click create connector.
It also supports batch discover-create from a URL list.

Connector source types:
- `json_feed`: pull a JSON feed directly
- `html_listing`: pull HTML listing page and extract product cards (title / price / stock / url)
- `jsonld_page`: pull one product page and parse JSON-LD Product schema
- `sitemap_jsonld`: pull sitemap `<loc>` URLs then parse JSON-LD Product schema from each page

Feed format example:

```json
{
  "website": { "name": "Shop A", "domain": "shop-a.com" },
  "merchant": { "name": "A Mobile", "contact": "owner@shop-a.com" },
  "products": [
    {
      "source_product_id": "iphone15-128-black",
      "title": "Apple iPhone 15 128GB Black",
      "canonical_title": "Apple iPhone 15 128GB",
      "brand": "Apple",
      "model": "iPhone 15",
      "category": "phone",
      "list_price": 5399,
      "sale_price": 4999,
      "currency": "CNY",
      "stock": 14,
      "product_url": "https://shop-a.com/item/iphone15-128"
    }
  ]
}
```

Local demo feed:
- `http://127.0.0.1:3000/feeds/demo-shop-a.json`
- `http://127.0.0.1:3000/feeds/demo-sitemap.xml`
- `http://127.0.0.1:3000/feeds/demo-product-1.html`
- `http://127.0.0.1:3000/feeds/demo-product-2.html`
- `http://127.0.0.1:3000/feeds/demo-listing.html`

Worker defaults (auto sync due connectors):

```bash
export SOURCE_SYNC_WORKER=on
export SOURCE_SYNC_TICK_SECONDS=60
export SOURCE_SYNC_BATCH_SIZE=20
export SOURCE_SYNC_FAIL_COOLDOWN_SECONDS=300
```

Source fetch guardrails:

```bash
# default: on in production, off in non-production
export SOURCE_BLOCK_PRIVATE_NETWORKS=on
# optional allowlist (comma separated)
export SOURCE_ALLOWED_HOSTS="shop-a.com,demo.example.com"
```

`source_options` supports:
- `allow_private` (boolean, default `false`) for trusted internal sources
- `max_items` (number, default `80`, html_listing only)
- `max_pages` (number, default `1`, html_listing only)
- `currency` (string, optional fallback currency for html_listing)
- `allow_cross_domain` (boolean, default `false`, sitemap_jsonld only)

### Batch Source Onboarding

Validate many sources at once:

```bash
curl -X POST http://127.0.0.1:3000/api/source/connectors/batch/validate \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "format":"json",
    "records":[
      {"name":"Shop A","website_domain":"shop-a.com","source_type":"json_feed","feed_url":"http://127.0.0.1:3000/feeds/demo-shop-a.json"},
      {"name":"Demo Site","website_domain":"demo.example.com","source_type":"jsonld_page","feed_url":"http://127.0.0.1:3000/feeds/demo-product-1.html"},
      {"name":"Demo Listing","website_domain":"demo.example.com","source_type":"html_listing","feed_url":"http://127.0.0.1:3000/feeds/demo-listing.html","source_options":{"max_items":30}}
    ],
    "options":{"limit":200}
  }'
```

### Auto Discover Connector by Website URL

```bash
curl -X POST http://127.0.0.1:3000/api/source/connectors/discover \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "website_url":"http://127.0.0.1:3000/feeds/demo-product-1.html"
  }'
```

Discover and create connector in one call (supports skip existing and optional sync):

```bash
curl -X POST http://127.0.0.1:3000/api/source/connectors/discover-create \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "website_url":"http://127.0.0.1:3000/feeds/demo-product-1.html",
    "options":{"skip_existing":true,"sync_after_create":false}
  }'
```

Batch discover and create connectors from website URL list:

```bash
curl -X POST http://127.0.0.1:3000/api/source/connectors/discover-create/batch \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "urls_text":"http://127.0.0.1:3000/feeds/demo-product-1.html\nhttp://127.0.0.1:3000/feeds/demo-product-2.html",
    "options":{"limit":100,"skip_existing":true,"sync_after_create":false}
  }'
```

Async batch mode (recommended for large lists):

```bash
# 1) create async job
curl -X POST http://127.0.0.1:3000/api/source/connectors/discover-create/batch/async \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "urls_text":"http://127.0.0.1:3000/feeds/demo-product-1.html\nhttp://127.0.0.1:3000/feeds/demo-product-2.html",
    "options":{"limit":100,"skip_existing":true,"sync_after_create":false}
  }'

# 2) poll by job id
curl -H "authorization: Bearer dev-operator-token" \
  http://127.0.0.1:3000/api/source/connectors/discover-create/batch/jobs/<job_id>
```

Async jobs are stored in DB table `source_batch_jobs` (migration `0010`) and support status polling.

Notes:
- `urls_text` supports one URL per line, and lines prefixed with `#` or `//` are ignored.
- `/sources.html` provides a "仅重试失败项" button after batch discover-create finishes.
- `/sources.html` supports importing URL list from `txt/csv` file and exporting failed rows as CSV.
- `/sources.html` supports retrying failed URLs by selected error code.
- `/sources.html` supports one-click retry for transient network errors (`REMOTE_SOURCE_TIMEOUT`, `REMOTE_SOURCE_FETCH_FAILED`) and shows code descriptions.

Create connectors in bulk (validate before create, skip existing by default):

```bash
curl -X POST http://127.0.0.1:3000/api/source/connectors/batch/create \
  -H "authorization: Bearer dev-operator-token" \
  -H "content-type: application/json" \
  -d '{
    "format":"csv",
    "records_text":"name,website_domain,website_name,merchant_name,source_type,feed_url\nShop A,shop-a.com,Shop A,A Mobile,json_feed,http://127.0.0.1:3000/feeds/demo-shop-a.json",
    "options":{"validate_before_create":true,"skip_existing":true}
  }'
```

## Import Payload Example

```json
{
  "records": [
    {
      "website": {
        "name": "Shop A",
        "domain": "shop-a.com"
      },
      "merchant": {
        "name": "A Mobile",
        "contact": "owner@shop-a.com"
      },
      "cluster": {
        "canonical_title": "Apple iPhone 15 128GB",
        "brand": "Apple",
        "model": "iPhone 15",
        "category": "phone",
        "confidence_score": 0.98
      },
      "product": {
        "source_product_id": "iphone15-128-black",
        "title": "Apple iPhone 15 128GB Black",
        "description": "Official stock",
        "image_urls": ["https://shop-a.com/img/iphone15.jpg"]
      },
      "offer": {
        "sku_code": "ip15-128-black",
        "list_price": 5399,
        "sale_price": 4999,
        "currency": "CNY",
        "stock": 14,
        "product_url": "https://shop-a.com/item/iphone15-128"
      },
      "match": {
        "source": "manual",
        "score": 0.98
      }
    }
  ]
}
```

## Frontend Files

- `apps/web/public/index.html`
- `apps/web/public/admin.html`
- `apps/web/public/sources.html`
- `apps/web/public/ads.html`
- `apps/web/public/assets/main.css`
- `apps/web/public/assets/main.js`
- `apps/web/public/assets/admin.css`
- `apps/web/public/assets/admin.js`
- `apps/web/public/assets/sources.css`
- `apps/web/public/assets/sources.js`
- `apps/web/public/assets/ads.css`
- `apps/web/public/assets/ads.js`

## Smoke Test

Run a full local smoke check (auth + merchant scope + ad chain):

```bash
./scripts/smoke.sh
```

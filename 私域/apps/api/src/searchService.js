import { query as dbQuery, hasDatabaseConfig } from "./db.js";
import { sampleClusters } from "./sampleData.js";

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

function normalizeText(value) {
  return String(value || "").trim().toLowerCase();
}

function tokenize(value) {
  return normalizeText(value)
    .split(/\s+/)
    .filter(Boolean);
}

function toNumber(value, fallback) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }
  return parsed;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function parseSearchParams(params) {
  const query = String(params.query || "");
  const sort = params.sort === "price_asc" ? "price_asc" : "relevance";
  const page = Math.max(DEFAULT_PAGE, toNumber(params.page, DEFAULT_PAGE));
  const pageSize = clamp(
    toNumber(params.page_size, DEFAULT_PAGE_SIZE),
    1,
    MAX_PAGE_SIZE
  );

  return {
    query,
    sort,
    page,
    pageSize
  };
}

function mapCluster(cluster, relevance) {
  const offers = [...cluster.offers].sort((a, b) => a.sale_price - b.sale_price);
  const minPrice = offers[0]?.sale_price ?? 0;
  const maxPrice = offers[offers.length - 1]?.sale_price ?? 0;
  const sourceSites = new Set(offers.map((offer) => offer.source_site));

  return {
    cluster_id: cluster.cluster_id,
    canonical_title: cluster.canonical_title,
    brand: cluster.brand,
    model: cluster.model,
    category: cluster.category,
    min_price: minPrice,
    max_price: maxPrice,
    sources_count: sourceSites.size,
    updated_at: cluster.updated_at,
    relevance_score: relevance,
    offers: offers.map((offer) => ({
      offer_id: offer.offer_id,
      source_site: offer.source_site,
      merchant_name: offer.merchant_name,
      product_title: offer.product_title,
      sale_price: offer.sale_price,
      list_price: offer.list_price,
      currency: offer.currency,
      stock: offer.stock,
      updated_at: offer.updated_at,
      product_url: offer.product_url
    }))
  };
}

function buildSearchText(cluster) {
  const offerTitles = cluster.offers.map((offer) => offer.product_title).join(" ");
  return normalizeText(
    `${cluster.canonical_title} ${cluster.brand} ${cluster.model} ${offerTitles}`
  );
}

function computeSampleRelevance(cluster, keyword) {
  const normalizedQuery = normalizeText(keyword);
  if (!normalizedQuery) {
    return 0;
  }

  const tokens = tokenize(normalizedQuery);
  const haystack = buildSearchText(cluster);

  let score = 0;
  if (haystack.includes(normalizedQuery)) {
    score += 10;
  }

  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += 2;
    }
  }

  if (normalizeText(cluster.brand) === normalizedQuery) {
    score += 3;
  }
  if (normalizeText(cluster.model).includes(normalizedQuery)) {
    score += 3;
  }

  return score;
}

function sortResults(results, sort) {
  if (sort === "price_asc") {
    return results.sort((a, b) => a.min_price - b.min_price);
  }

  return results.sort((a, b) => {
    if (b.relevance_score !== a.relevance_score) {
      return b.relevance_score - a.relevance_score;
    }
    return a.min_price - b.min_price;
  });
}

function searchFromSample(params) {
  const { query, sort, page, pageSize } = parseSearchParams(params);

  const withScore = sampleClusters
    .map((cluster) => ({
      cluster,
      relevance: computeSampleRelevance(cluster, query)
    }))
    .filter((item) => {
      if (!query.trim()) {
        return true;
      }
      return item.relevance > 0;
    })
    .map((item) => mapCluster(item.cluster, item.relevance));

  const sorted = sortResults(withScore, sort);
  const total = sorted.length;
  const start = (page - 1) * pageSize;
  const end = start + pageSize;

  return {
    query,
    sort,
    page,
    page_size: pageSize,
    total,
    data_source: "sample",
    results: sorted.slice(start, end)
  };
}

function mapOfferRow(row) {
  return {
    offer_id: Number(row.offer_id),
    source_site: row.source_site,
    merchant_name: row.merchant_name,
    product_title: row.product_title,
    sale_price: Number(row.sale_price),
    list_price: Number(row.list_price),
    currency: row.currency,
    stock: Number(row.stock),
    updated_at: row.updated_at,
    product_url: row.product_url
  };
}

async function searchFromDatabase(params) {
  const { query, sort, page, pageSize } = parseSearchParams(params);
  const keyword = query.trim();
  const hasKeyword = keyword.length > 0;
  const searchLike = `%${keyword}%`;
  const offset = (page - 1) * pageSize;

  const totalSql = `
    SELECT COUNT(DISTINCT pc.id)::int AS total
    FROM product_clusters pc
    JOIN product_cluster_items pci ON pci.cluster_id = pc.id
    JOIN products p ON p.id = pci.product_id
    WHERE ($1::boolean = false OR
      pc.canonical_title ILIKE $2 OR
      COALESCE(pc.brand, '') ILIKE $2 OR
      COALESCE(pc.model, '') ILIKE $2 OR
      p.title ILIKE $2
    )
  `;

  const totalResult = await dbQuery(totalSql, [hasKeyword, searchLike]);
  const total = Number(totalResult.rows[0]?.total || 0);

  if (total === 0) {
    return {
      query,
      sort,
      page,
      page_size: pageSize,
      total: 0,
      data_source: "database",
      results: []
    };
  }

  const orderBy =
    sort === "price_asc"
      ? "min_price ASC, cluster_id ASC"
      : "relevance_score DESC, min_price ASC, cluster_id ASC";

  const clusterSql = `
    SELECT
      pc.id AS cluster_id,
      pc.canonical_title,
      COALESCE(pc.brand, '') AS brand,
      COALESCE(pc.model, '') AS model,
      COALESCE(pc.category, '') AS category,
      MIN(o.sale_price)::float8 AS min_price,
      MAX(o.sale_price)::float8 AS max_price,
      COUNT(DISTINCT w.id)::int AS sources_count,
      MAX(o.updated_at) AS updated_at,
      CASE
        WHEN $1::boolean = false THEN 0
        ELSE
          (
            CASE WHEN pc.canonical_title ILIKE $2 THEN 10 ELSE 0 END +
            CASE WHEN COALESCE(pc.brand, '') ILIKE $2 THEN 3 ELSE 0 END +
            CASE WHEN COALESCE(pc.model, '') ILIKE $2 THEN 3 ELSE 0 END +
            CASE WHEN EXISTS (
              SELECT 1
              FROM product_cluster_items pci2
              JOIN products p2 ON p2.id = pci2.product_id
              WHERE pci2.cluster_id = pc.id
                AND p2.title ILIKE $2
            ) THEN 2 ELSE 0 END
          )
      END::int AS relevance_score
    FROM product_clusters pc
    JOIN product_cluster_items pci ON pci.cluster_id = pc.id
    JOIN products p ON p.id = pci.product_id
    JOIN offers o ON o.product_id = p.id
    JOIN websites w ON w.id = p.website_id
    WHERE ($1::boolean = false OR
      pc.canonical_title ILIKE $2 OR
      COALESCE(pc.brand, '') ILIKE $2 OR
      COALESCE(pc.model, '') ILIKE $2 OR
      p.title ILIKE $2
    )
    GROUP BY pc.id, pc.canonical_title, pc.brand, pc.model, pc.category
    ORDER BY ${orderBy}
    LIMIT $3 OFFSET $4
  `;

  const clusterResult = await dbQuery(clusterSql, [
    hasKeyword,
    searchLike,
    pageSize,
    offset
  ]);

  if (clusterResult.rows.length === 0) {
    return {
      query,
      sort,
      page,
      page_size: pageSize,
      total: 0,
      data_source: "database",
      results: []
    };
  }

  const clusterIds = clusterResult.rows.map((row) => Number(row.cluster_id));
  const offerSql = `
    SELECT
      pc.id AS cluster_id,
      o.id AS offer_id,
      w.domain AS source_site,
      m.name AS merchant_name,
      p.title AS product_title,
      o.sale_price::float8 AS sale_price,
      o.list_price::float8 AS list_price,
      o.currency,
      o.stock::int AS stock,
      o.updated_at,
      o.product_url
    FROM product_clusters pc
    JOIN product_cluster_items pci ON pci.cluster_id = pc.id
    JOIN products p ON p.id = pci.product_id
    JOIN merchants m ON m.id = p.merchant_id
    JOIN websites w ON w.id = p.website_id
    JOIN offers o ON o.product_id = p.id
    WHERE pc.id = ANY($1::bigint[])
    ORDER BY pc.id ASC, o.sale_price ASC
  `;

  const offerResult = await dbQuery(offerSql, [clusterIds]);
  const offerMap = new Map();

  for (const row of offerResult.rows) {
    const clusterId = Number(row.cluster_id);
    const collection = offerMap.get(clusterId) || [];
    collection.push(mapOfferRow(row));
    offerMap.set(clusterId, collection);
  }

  const results = clusterResult.rows.map((row) => ({
    cluster_id: Number(row.cluster_id),
    canonical_title: row.canonical_title,
    brand: row.brand,
    model: row.model,
    category: row.category,
    min_price: Number(row.min_price),
    max_price: Number(row.max_price),
    sources_count: Number(row.sources_count),
    updated_at: row.updated_at,
    relevance_score: Number(row.relevance_score),
    offers: offerMap.get(Number(row.cluster_id)) || []
  }));

  return {
    query,
    sort,
    page,
    page_size: pageSize,
    total,
    data_source: "database",
    results
  };
}

export async function searchClusters(params) {
  if (!hasDatabaseConfig()) {
    return searchFromSample(params);
  }

  try {
    return await searchFromDatabase(params);
  } catch (error) {
    const fallback = searchFromSample(params);
    return {
      ...fallback,
      fallback_reason: String(
        error && error.message ? error.message : "database search failed"
      )
    };
  }
}

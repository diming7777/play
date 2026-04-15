import { hasDatabaseConfig, withTransaction } from "./db.js";

function mustText(value, label) {
  const text = String(value || "").trim();
  if (!text) {
    throw new Error(`INVALID_${label.toUpperCase()}`);
  }
  return text;
}

function optionalText(value) {
  const text = String(value || "").trim();
  return text || null;
}

function asNumber(value, fallback) {
  const num = Number(value);
  if (Number.isNaN(num)) {
    return fallback;
  }
  return num;
}

async function upsertWebsite(client, website) {
  const name = mustText(website?.name, "website_name");
  const domain = mustText(website?.domain, "website_domain");

  const result = await client.query(
    `
      INSERT INTO websites(name, domain, status)
      VALUES($1, $2, 'active')
      ON CONFLICT(domain)
      DO UPDATE SET name = EXCLUDED.name, status = 'active'
      RETURNING id
    `,
    [name, domain]
  );

  return result.rows[0].id;
}

async function findOrCreateMerchant(client, merchant) {
  const name = mustText(merchant?.name, "merchant_name");
  const contact = optionalText(merchant?.contact);

  const existing = await client.query(
    `
      SELECT id
      FROM merchants
      WHERE name = $1
      LIMIT 1
    `,
    [name]
  );

  if (existing.rows.length > 0) {
    const merchantId = existing.rows[0].id;
    await client.query(
      `
        UPDATE merchants
        SET contact = COALESCE($2, contact), status = 'active'
        WHERE id = $1
      `,
      [merchantId, contact]
    );
    return merchantId;
  }

  const inserted = await client.query(
    `
      INSERT INTO merchants(name, contact, status)
      VALUES($1, $2, 'active')
      RETURNING id
    `,
    [name, contact]
  );

  return inserted.rows[0].id;
}

async function findOrCreateCluster(client, cluster, fallbackTitle) {
  const canonicalTitle = mustText(
    cluster?.canonical_title || fallbackTitle,
    "cluster_canonical_title"
  );
  const brand = optionalText(cluster?.brand);
  const model = optionalText(cluster?.model);
  const category = optionalText(cluster?.category);
  const confidence = asNumber(cluster?.confidence_score, 0.8);

  const existing = await client.query(
    `
      SELECT id
      FROM product_clusters
      WHERE canonical_title = $1
        AND COALESCE(brand, '') = COALESCE($2, '')
        AND COALESCE(model, '') = COALESCE($3, '')
      LIMIT 1
    `,
    [canonicalTitle, brand, model]
  );

  if (existing.rows.length > 0) {
    const clusterId = existing.rows[0].id;
    await client.query(
      `
        UPDATE product_clusters
        SET category = COALESCE($2, category),
            confidence_score = GREATEST(confidence_score, $3),
            updated_at = NOW()
        WHERE id = $1
      `,
      [clusterId, category, confidence]
    );
    return clusterId;
  }

  const inserted = await client.query(
    `
      INSERT INTO product_clusters(canonical_title, brand, model, category, confidence_score)
      VALUES($1, $2, $3, $4, $5)
      RETURNING id
    `,
    [canonicalTitle, brand, model, category, confidence]
  );

  return inserted.rows[0].id;
}

async function upsertProduct(client, input) {
  const sourceProductId = mustText(input.product?.source_product_id, "source_product_id");
  const title = mustText(input.product?.title, "product_title");
  const description = optionalText(input.product?.description);
  const brand = optionalText(input.cluster?.brand);
  const model = optionalText(input.cluster?.model);
  const category = optionalText(input.cluster?.category);
  const imageUrls = Array.isArray(input.product?.image_urls)
    ? input.product.image_urls.map((url) => String(url))
    : [];

  const result = await client.query(
    `
      INSERT INTO products(
        merchant_id,
        website_id,
        source_product_id,
        title,
        description,
        brand,
        model,
        category,
        image_urls,
        status,
        updated_at
      )
      VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, 'active', NOW())
      ON CONFLICT(website_id, source_product_id)
      DO UPDATE SET
        merchant_id = EXCLUDED.merchant_id,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        brand = EXCLUDED.brand,
        model = EXCLUDED.model,
        category = EXCLUDED.category,
        image_urls = EXCLUDED.image_urls,
        status = 'active',
        updated_at = NOW()
      RETURNING id
    `,
    [
      input.merchantId,
      input.websiteId,
      sourceProductId,
      title,
      description,
      brand,
      model,
      category,
      imageUrls
    ]
  );

  return result.rows[0].id;
}

async function upsertOffer(client, productId, offer) {
  const skuCode = optionalText(offer?.sku_code);
  const listPrice = asNumber(offer?.list_price, 0);
  const salePrice = asNumber(offer?.sale_price, 0);
  const currency = mustText(offer?.currency || "CNY", "currency");
  const stock = Math.max(0, Math.trunc(asNumber(offer?.stock, 0)));
  const productUrl = mustText(offer?.product_url, "product_url");

  const existing = await client.query(
    `
      SELECT id
      FROM offers
      WHERE product_id = $1
        AND (
          (sku_code IS NULL AND $2::text IS NULL) OR
          sku_code = $2
        )
      LIMIT 1
    `,
    [productId, skuCode]
  );

  if (existing.rows.length > 0) {
    const offerId = existing.rows[0].id;
    await client.query(
      `
        UPDATE offers
        SET list_price = $2,
            sale_price = $3,
            currency = $4,
            stock = $5,
            product_url = $6,
            updated_at = NOW()
        WHERE id = $1
      `,
      [offerId, listPrice, salePrice, currency, stock, productUrl]
    );
    return offerId;
  }

  const inserted = await client.query(
    `
      INSERT INTO offers(
        product_id,
        sku_code,
        list_price,
        sale_price,
        currency,
        stock,
        product_url,
        updated_at
      )
      VALUES($1, $2, $3, $4, $5, $6, $7, NOW())
      RETURNING id
    `,
    [productId, skuCode, listPrice, salePrice, currency, stock, productUrl]
  );

  return inserted.rows[0].id;
}

async function upsertClusterMapping(client, clusterId, productId, match) {
  const source = optionalText(match?.source) || "manual";
  const score = asNumber(match?.score, 0.9);

  await client.query(
    `
      INSERT INTO product_cluster_items(cluster_id, product_id, match_source, match_score)
      VALUES($1, $2, $3, $4)
      ON CONFLICT(cluster_id, product_id)
      DO UPDATE SET match_source = EXCLUDED.match_source, match_score = EXCLUDED.match_score
    `,
    [clusterId, productId, source, score]
  );
}

async function insertPriceHistory(client, offerId, salePrice) {
  await client.query(
    `
      INSERT INTO offer_price_history(offer_id, sale_price)
      VALUES($1, $2)
    `,
    [offerId, salePrice]
  );
}

export async function importProductsBatch(payload) {
  if (!hasDatabaseConfig()) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }

  const records = Array.isArray(payload?.records) ? payload.records : [];
  if (records.length === 0) {
    throw new Error("EMPTY_RECORDS");
  }

  return withTransaction(async (client) => {
    let processed = 0;
    const clusterIds = new Set();
    const websiteIds = new Set();

    for (const record of records) {
      const websiteId = await upsertWebsite(client, record.website || {});
      const merchantId = await findOrCreateMerchant(client, record.merchant || {});
      const clusterId = await findOrCreateCluster(
        client,
        record.cluster || {},
        record.product?.title
      );

      const productId = await upsertProduct(client, {
        websiteId,
        merchantId,
        product: record.product || {},
        cluster: record.cluster || {}
      });

      const offerId = await upsertOffer(client, productId, record.offer || {});
      await upsertClusterMapping(client, clusterId, productId, record.match || {});
      await insertPriceHistory(client, offerId, asNumber(record.offer?.sale_price, 0));

      clusterIds.add(clusterId);
      websiteIds.add(websiteId);
      processed += 1;
    }

    return {
      processed,
      clusters_touched: clusterIds.size,
      websites_touched: websiteIds.size
    };
  });
}

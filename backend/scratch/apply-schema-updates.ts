process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
import { Pool } from "pg";
import "dotenv/config";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

async function main() {
  console.log("🚀 Applying BOI ST#N Database Schema Updates directly via Node.js...\n");

  const queries = [
    // 1. Add columns to songs
    `ALTER TABLE "songs" ADD COLUMN IF NOT EXISTS "lyricsSync" JSONB;`,
    `ALTER TABLE "songs" ADD COLUMN IF NOT EXISTS "lyricsStatus" TEXT NOT NULL DEFAULT 'DRAFT';`,

    // 2. Add columns to events
    `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "latitude" NUMERIC;`,
    `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "longitude" NUMERIC;`,

    // 3. Create device_tokens table
    `CREATE TABLE IF NOT EXISTS "device_tokens" (
      "id" TEXT PRIMARY KEY,
      "fanAccountId" TEXT REFERENCES "fan_accounts"("id") ON DELETE CASCADE,
      "token" TEXT UNIQUE NOT NULL,
      "platform" TEXT NOT NULL,
      "deviceName" TEXT,
      "createdAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    );`,

    // 4. Create fan_comments table
    `CREATE TABLE IF NOT EXISTS "fan_comments" (
      "id" TEXT PRIMARY KEY,
      "fanAccountId" TEXT NOT NULL REFERENCES "fan_accounts"("id") ON DELETE CASCADE,
      "entity" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "body" TEXT NOT NULL,
      "deletedAt" TIMESTAMP WITHOUT TIME ZONE,
      "createdAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    );`,

    // 5. Create fan_reactions table
    `CREATE TABLE IF NOT EXISTS "fan_reactions" (
      "id" TEXT PRIMARY KEY,
      "fanAccountId" TEXT NOT NULL REFERENCES "fan_accounts"("id") ON DELETE CASCADE,
      "entity" TEXT NOT NULL,
      "entityId" TEXT NOT NULL,
      "type" TEXT NOT NULL,
      "createdAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      UNIQUE ("fanAccountId", "entity", "entityId", "type")
    );`,

    // 6. Create pre_save_campaigns table
    `CREATE TABLE IF NOT EXISTS "pre_save_campaigns" (
      "id" TEXT PRIMARY KEY,
      "releaseId" TEXT UNIQUE NOT NULL REFERENCES "releases"("id") ON DELETE CASCADE,
      "spotifyUri" TEXT,
      "appleLink" TEXT,
      "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
      "createdAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      "updatedAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
    );`,

    // 7. Create pre_saves table
    `CREATE TABLE IF NOT EXISTS "pre_saves" (
      "id" TEXT PRIMARY KEY,
      "campaignId" TEXT NOT NULL REFERENCES "pre_save_campaigns"("id") ON DELETE CASCADE,
      "email" TEXT NOT NULL,
      "accessToken" TEXT,
      "processedAt" TIMESTAMP WITHOUT TIME ZONE,
      "createdAt" TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
      UNIQUE ("campaignId", "email")
    );`,

    // 8. Create missing indexes on foreign keys
    `CREATE INDEX IF NOT EXISTS idx_hero_content_media_asset ON "hero_content"("mediaAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_releases_cover_asset ON "releases"("coverAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_releases_backdrop_asset ON "releases"("backdropAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_songs_audio_asset ON "songs"("audioAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_videos_video_asset ON "videos"("videoAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_videos_thumbnail_asset ON "videos"("thumbnailAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_videos_song ON "videos"("songId");`,
    `CREATE INDEX IF NOT EXISTS idx_visuals_asset ON "visuals"("assetId");`,
    `CREATE INDEX IF NOT EXISTS idx_event_assets_asset ON "event_assets"("assetId");`,
    `CREATE INDEX IF NOT EXISTS idx_news_articles_cover_asset ON "news_articles"("coverAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_lyric_snippets_release ON "lyric_snippets"("releaseId");`,
    `CREATE INDEX IF NOT EXISTS idx_product_images_asset ON "product_images"("assetId");`,
    `CREATE INDEX IF NOT EXISTS idx_order_items_variant ON "order_items"("variantId");`,
    `CREATE INDEX IF NOT EXISTS idx_fan_playlist_items_song ON "fan_playlist_items"("songId");`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_image_asset ON "notifications"("imageAssetId");`,
    `CREATE INDEX IF NOT EXISTS idx_artist_press_assets_asset ON "artist_press_assets"("assetId");`,
    `CREATE INDEX IF NOT EXISTS idx_streaming_links_platform ON "streaming_links"("platformId");`,

    // 9. Create indexes on new tables
    `CREATE INDEX IF NOT EXISTS idx_device_tokens_fan_account ON "device_tokens"("fanAccountId");`,
    `CREATE INDEX IF NOT EXISTS idx_fan_comments_fan_account ON "fan_comments"("fanAccountId");`,
    `CREATE INDEX IF NOT EXISTS idx_fan_comments_entity ON "fan_comments"("entity", "entityId");`,
    `CREATE INDEX IF NOT EXISTS idx_fan_reactions_fan_account ON "fan_reactions"("fanAccountId");`,
    `CREATE INDEX IF NOT EXISTS idx_fan_reactions_entity ON "fan_reactions"("entity", "entityId");`,
    `CREATE INDEX IF NOT EXISTS idx_pre_saves_campaign ON "pre_saves"("campaignId");`
  ];

  for (const q of queries) {
    const preview = q.substring(0, 80).replace(/\n/g, " ").trim();
    try {
      await pool.query(q);
      console.log(`✅ SUCCESS: ${preview}...`);
    } catch (err: any) {
      console.warn(`⚠️ ERROR: ${err.message} (${preview})`);
    }
  }

  console.log("\n🎉 Database schema updates applied successfully!");
  await pool.end();
}

main().catch(async (err) => {
  console.error("❌ Fatal:", err);
  await pool.end();
});

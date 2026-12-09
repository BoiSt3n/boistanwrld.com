-- BOI ST#N: remove the merch store and sales until the fan base has grown.
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Wrapped in a transaction: if any line fails, nothing changes.
-- PERMANENT: deletes the merch tables (all empty except 5 placeholder categories).

BEGIN;

DROP TABLE IF EXISTS order_items, payments, orders, product_images, product_variants, products, product_categories;
DROP TYPE IF EXISTS "OrderStatus", "PaymentStatus", "ProductStatus";
DELETE FROM site_settings WHERE key = 'merch_enabled';

-- AnalyticsEventType without MERCH_VIEW / MERCH_ADD_CART / MERCH_PURCHASE
DROP VIEW IF EXISTS v_top_content_30d;
ALTER TYPE "AnalyticsEventType" RENAME TO "AnalyticsEventType_old";
CREATE TYPE "AnalyticsEventType" AS ENUM ('PAGE_VIEW','STREAM_CLICK','SOCIAL_CLICK','VIDEO_PLAY','VIDEO_PAUSE','VIDEO_COMPLETE','MEDIA_VIEW','FAN_SIGNUP','EVENT_INTEREST','PLAYER_PREVIEW','SONG_LIKE','RELEASE_VIEW','NEWS_VIEW','SHARE','SEARCH','NOTIFICATION_CLICK','DOWNLOAD','SONG_PLAYED','LETTER_COMPLETED','PLAYLIST_ADDED','PLAYLIST_LINK_COPIED');
ALTER TABLE analytics_events ALTER COLUMN type TYPE "AnalyticsEventType" USING type::text::"AnalyticsEventType";
DROP TYPE "AnalyticsEventType_old";
CREATE VIEW v_top_content_30d AS
SELECT entity,
    "entityId",
    count(*) AS total_events,
    count(CASE WHEN type = 'PAGE_VIEW'::"AnalyticsEventType" THEN 1 ELSE NULL::integer END) AS page_views,
    count(CASE WHEN type = 'STREAM_CLICK'::"AnalyticsEventType" THEN 1 ELSE NULL::integer END) AS stream_clicks,
    count(CASE WHEN type = 'VIDEO_PLAY'::"AnalyticsEventType" THEN 1 ELSE NULL::integer END) AS video_plays,
    count(DISTINCT "visitorHash") AS unique_visitors
FROM analytics_events
WHERE "createdAt" > (now() - '30 days'::interval) AND entity IS NOT NULL
GROUP BY entity, "entityId"
ORDER BY (count(*)) DESC;

-- NotificationType without MERCH_DROP
ALTER TYPE "NotificationType" RENAME TO "NotificationType_old";
CREATE TYPE "NotificationType" AS ENUM ('NEW_RELEASE','UPCOMING_EVENT','NEWS_POST','NEWSLETTER','EXCLUSIVE','SYSTEM');
ALTER TABLE notifications ALTER COLUMN type TYPE "NotificationType" USING type::text::"NotificationType";
DROP TYPE "NotificationType_old";

-- VisualType without MERCHANDISE
ALTER TYPE "VisualType" RENAME TO "VisualType_old";
CREATE TYPE "VisualType" AS ENUM ('HERO','LIFESTYLE','STUDIO','PERFORMANCE','EDITORIAL','PRESS','COVER_ART','MUSIC_VIDEO','BEHIND_THE_SCENES','BACKDROP','ARTWORK');
ALTER TABLE visuals ALTER COLUMN type TYPE "VisualType" USING type::text::"VisualType";
ALTER TABLE media_assets ALTER COLUMN "visualType" TYPE "VisualType" USING "visualType"::text::"VisualType";
DROP TYPE "VisualType_old";

-- Permission without MANAGE_MERCH
ALTER TABLE users ALTER COLUMN permissions DROP DEFAULT;
ALTER TYPE "Permission" RENAME TO "Permission_old";
CREATE TYPE "Permission" AS ENUM ('MANAGE_USERS','MANAGE_CONTENT','MANAGE_RELEASES','MANAGE_EVENTS','MANAGE_MEDIA','MANAGE_ANALYTICS','MANAGE_FANS','MANAGE_SETTINGS','VIEW_ANALYTICS','VIEW_FANS');
ALTER TABLE users ALTER COLUMN permissions TYPE "Permission"[] USING permissions::text[]::"Permission"[];
ALTER TABLE users ALTER COLUMN permissions SET DEFAULT ARRAY[]::"Permission"[];
DROP TYPE "Permission_old";

COMMIT;

/**
 * BOI ST#N — Production Seed Script v2
 *
 * Idempotent: safe to run repeatedly (upsert everywhere).
 * Reflects the new StreamingPlatform relational architecture.
 *
 * Usage: npx tsx prisma/seed.ts
 */

import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DIRECT_URL or DATABASE_URL in backend/.env before seeding.");
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env before seeding.");
}

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: 3,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// ─── Helpers ─────────────────────────────────────────────────

function slug(name: string) {
  return name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

// ─── Main ─────────────────────────────────────────────────────

async function main() {
  console.log("🌱 Seeding BOI ST#N database (v2 — platform-agnostic)...\n");

  // ── 1. Admin User ────────────────────────────────────────
  const hashedPassword = await bcrypt.hash(
    process.env.ADMIN_PASSWORD!,
    12
  );

  await prisma.user.upsert({
    where: { email: process.env.ADMIN_EMAIL! },
    update: {},
    create: {
      email: process.env.ADMIN_EMAIL!,
      passwordHash: hashedPassword,
      name: "BOI ST#N Admin",
      role: "SUPER_ADMIN",
    },
  });
  console.log(`✅ Admin user: ${process.env.ADMIN_EMAIL!} (SUPER_ADMIN)`);

  // ── 2. Streaming Platform Registry ──────────────────────
  // This is the canonical list of platforms.
  // Add/remove platforms here or via the admin dashboard — no code changes needed.
  const streamingPlatforms = [
    {
      id: "sp-apple-music",
      name: "Apple Music",
      slug: "apple-music",
      icon: "si-applemusic",
      color: "#FC3C44",
      category: "streaming",
      embedSupported: true,
      embedTemplate: "https://embed.music.apple.com/gb/album/{id}",
      urlTemplate: "https://music.apple.com/gb/album/{id}",
      sortOrder: 1,
    },
    {
      id: "sp-spotify",
      name: "Spotify",
      slug: "spotify",
      icon: "si-spotify",
      color: "#1DB954",
      category: "streaming",
      embedSupported: true,
      embedTemplate: "https://open.spotify.com/embed/album/{id}",
      urlTemplate: "https://open.spotify.com/album/{id}",
      sortOrder: 2,
    },
    {
      id: "sp-youtube-music",
      name: "YouTube Music",
      slug: "youtube-music",
      icon: "si-youtubemusic",
      color: "#FF0000",
      category: "streaming",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://music.youtube.com/playlist?list={id}",
      sortOrder: 3,
    },
    {
      id: "sp-boomplay",
      name: "Boomplay",
      slug: "boomplay",
      icon: "si-boomplay",
      color: "#00A6E4",
      category: "streaming",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://www.boomplay.com/albums/{id}",
      sortOrder: 4,
    },
    {
      id: "sp-soundcloud",
      name: "SoundCloud",
      slug: "soundcloud",
      icon: "si-soundcloud",
      color: "#FF5500",
      category: "streaming",
      embedSupported: true,
      embedTemplate: "https://w.soundcloud.com/player/?url=https://soundcloud.com/{id}&color=%23FF5500&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false",
      urlTemplate: "https://soundcloud.com/{id}",
      sortOrder: 5,
    },
    {
      id: "sp-deezer",
      name: "Deezer",
      slug: "deezer",
      icon: "si-deezer",
      color: "#A238FF",
      category: "streaming",
      embedSupported: true,
      embedTemplate: "https://widget.deezer.com/widget/dark/album/{id}",
      urlTemplate: "https://www.deezer.com/album/{id}",
      sortOrder: 6,
    },
    {
      id: "sp-tidal",
      name: "Tidal",
      slug: "tidal",
      icon: "si-tidal",
      color: "#000000",
      category: "streaming",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://tidal.com/browse/album/{id}",
      sortOrder: 7,
    },
    {
      id: "sp-amazon-music",
      name: "Amazon Music",
      slug: "amazon-music",
      icon: "si-amazonmusic",
      color: "#25D1DA",
      category: "streaming",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://music.amazon.com/albums/{id}",
      sortOrder: 8,
    },
    // Social / other platforms (for PlatformLink global links)
    {
      id: "sp-youtube",
      name: "YouTube",
      slug: "youtube",
      icon: "si-youtube",
      color: "#FF0000",
      category: "social",
      embedSupported: true,
      embedTemplate: "https://www.youtube.com/embed/{id}",
      urlTemplate: "https://www.youtube.com/watch?v={id}",
      sortOrder: 1,
    },
    {
      id: "sp-instagram",
      name: "Instagram",
      slug: "instagram",
      icon: "si-instagram",
      color: "#E1306C",
      category: "social",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://www.instagram.com/{id}",
      sortOrder: 2,
    },
    {
      id: "sp-tiktok",
      name: "TikTok",
      slug: "tiktok",
      icon: "si-tiktok",
      color: "#010101",
      category: "social",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://www.tiktok.com/@{id}",
      sortOrder: 3,
    },
    {
      id: "sp-x",
      name: "X (Twitter)",
      slug: "x",
      icon: "si-x",
      color: "#000000",
      category: "social",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://x.com/{id}",
      sortOrder: 4,
    },
    {
      id: "sp-facebook",
      name: "Facebook",
      slug: "facebook",
      icon: "si-facebook",
      color: "#1877F2",
      category: "social",
      embedSupported: false,
      embedTemplate: null,
      urlTemplate: "https://www.facebook.com/{id}",
      sortOrder: 5,
    },
  ];

  for (const platform of streamingPlatforms) {
    await prisma.streamingPlatform.upsert({
      where: { id: platform.id },
      update: {
        name: platform.name,
        icon: platform.icon,
        color: platform.color,
        embedSupported: platform.embedSupported,
        embedTemplate: platform.embedTemplate,
        urlTemplate: platform.urlTemplate,
        sortOrder: platform.sortOrder,
        isActive: true,
      },
      create: platform,
    });
  }
  console.log(`✅ Streaming platforms: ${streamingPlatforms.length} registered`);

  const profile = await prisma.artistProfile.upsert({
    where: { id: "seed-artist-profile" },
    update: {},
    create: {
      id: "seed-artist-profile",
      stageName: "BOI ST#N",
      bio: "BOI ST#N is a Nigerian Afrobeats artist blending pain, confidence, and cinematic storytelling. Every song is a letter to someone.",
      shortBio: "Afrobeats. Pain. Confidence. Cinematic.",
      genre: ["Afrobeats", "Afropop"],
      origin: "Nigeria",
      isActive: true,
    },
  });
  console.log("✅ Artist profile: BOI ST#N");

  // ── 4. Artist Social Links ───────────────────────────────
  const socialLinks = [
    { platform: "INSTAGRAM" as const, url: "https://www.instagram.com/boistn", handle: "@boistn", sortOrder: 1 },
    { platform: "TIKTOK" as const,    url: "https://www.tiktok.com/@boistn",   handle: "@boistn", sortOrder: 2 },
    { platform: "YOUTUBE" as const,   url: "https://www.youtube.com/@boistn",  handle: "@boistn", sortOrder: 3 },
    { platform: "X" as const,         url: "https://x.com/boistn",             handle: "@boistn", sortOrder: 4 },
    { platform: "FACEBOOK" as const,  url: "https://www.facebook.com/boistn",  handle: "boistn",  sortOrder: 5 },
  ];

  for (const link of socialLinks) {
    await prisma.artistSocialLink.upsert({
      where: { profileId_platform: { profileId: profile.id, platform: link.platform } },
      update: {},
      create: { profileId: profile.id, ...link },
    });
  }
  console.log(`✅ Social links: ${socialLinks.length} platforms`);

  // ── 5. Artist Streaming Links ────────────────────────────
  // Uses StreamingPlatform FKs — Audiomack removed, Apple Music is primary
  const artistStreamingLinks = [
    { platformId: "sp-apple-music",   url: "https://music.apple.com/artist/boistn",              sortOrder: 1 },
    { platformId: "sp-spotify",       url: "https://open.spotify.com/artist/boistn",              sortOrder: 2 },
    { platformId: "sp-youtube-music", url: "https://music.youtube.com/channel/boistn",           sortOrder: 3 },
    { platformId: "sp-boomplay",      url: "https://www.boomplay.com/search/default/boistn",     sortOrder: 4 },
    { platformId: "sp-soundcloud",    url: "https://soundcloud.com/boistn",                      sortOrder: 5 },
    { platformId: "sp-deezer",        url: "https://www.deezer.com/artist/boistn",               sortOrder: 6 },
    { platformId: "sp-tidal",         url: "https://tidal.com/browse/artist/boistn",             sortOrder: 7 },
    { platformId: "sp-amazon-music",  url: "https://music.amazon.com/artists/boistn",            sortOrder: 8 },
  ];

  for (const link of artistStreamingLinks) {
    await prisma.artistStreamingLink.upsert({
      where: { profileId_platformId: { profileId: profile.id, platformId: link.platformId } },
      update: { url: link.url, sortOrder: link.sortOrder },
      create: { profileId: profile.id, ...link, isActive: true },
    });
  }
  console.log(`✅ Streaming links: ${artistStreamingLinks.length} platforms (Apple Music primary)`);

  // ── 6. Platform Links (Global footer/bio) ───────────────
  // Streaming entries linked to StreamingPlatform; social entries use icon field
  const platformLinks = [
    // Streaming (linked to StreamingPlatform)
    { id: "pl-apple-music",   platformId: "sp-apple-music",   label: "Apple Music",   url: "https://music.apple.com/artist/boistn",             category: "streaming", sortOrder: 1 },
    { id: "pl-spotify",       platformId: "sp-spotify",       label: "Spotify",       url: "https://open.spotify.com/artist/boistn",             category: "streaming", sortOrder: 2 },
    { id: "pl-youtube-music", platformId: "sp-youtube-music", label: "YouTube Music", url: "https://music.youtube.com/channel/boistn",          category: "streaming", sortOrder: 3 },
    { id: "pl-boomplay",      platformId: "sp-boomplay",      label: "Boomplay",      url: "https://www.boomplay.com/search/default/boistn",    category: "streaming", sortOrder: 4 },
    { id: "pl-soundcloud",    platformId: "sp-soundcloud",    label: "SoundCloud",    url: "https://soundcloud.com/boistn",                     category: "streaming", sortOrder: 5 },
    { id: "pl-deezer",        platformId: "sp-deezer",        label: "Deezer",        url: "https://www.deezer.com/artist/boistn",              category: "streaming", sortOrder: 6 },
    { id: "pl-tidal",         platformId: "sp-tidal",         label: "Tidal",         url: "https://tidal.com/browse/artist/boistn",            category: "streaming", sortOrder: 7 },
    { id: "pl-amazon-music",  platformId: "sp-amazon-music",  label: "Amazon Music",  url: "https://music.amazon.com/artists/boistn",           category: "streaming", sortOrder: 8 },
    // Social (icon field used for display; no StreamingPlatform FK needed)
    { id: "pl-instagram",     platformId: "sp-instagram",     label: "Instagram",     url: "https://www.instagram.com/boistn",                  category: "social",    sortOrder: 1 },
    { id: "pl-tiktok",        platformId: "sp-tiktok",        label: "TikTok",        url: "https://www.tiktok.com/@boistn",                    category: "social",    sortOrder: 2 },
    { id: "pl-youtube",       platformId: "sp-youtube",       label: "YouTube",       url: "https://www.youtube.com/@boistn",                   category: "social",    sortOrder: 3 },
    { id: "pl-x",             platformId: "sp-x",             label: "X",             url: "https://x.com/boistn",                              category: "social",    sortOrder: 4 },
    { id: "pl-facebook",      platformId: "sp-facebook",      label: "Facebook",      url: "https://www.facebook.com/boistn",                   category: "social",    sortOrder: 5 },
  ];

  for (const link of platformLinks) {
    await prisma.platformLink.upsert({
      where: { id: link.id },
      update: { url: link.url, label: link.label, sortOrder: link.sortOrder, isActive: true },
      create: { ...link, isActive: true },
    });
  }
  console.log(`✅ Platform links: ${platformLinks.length} entries`);

  // ── 7. Hero Content ──────────────────────────────────────
  await prisma.heroContent.upsert({
    where: { id: "seed-hero" },
    update: {},
    create: {
      id: "seed-hero",
      eyebrow: "Every song is a letter to someone.",
      title: "BOI ST#N",
      subtitle: "For the things we feel but don't know how to say.",
      body: "Cinematic artist ecosystem. Uncompromising sound, storytelling, and visuals.",
      primaryCtaText: "Stream Now",
      primaryCtaHref: "https://music.apple.com/artist/boistn",
      isActive: true,
    },
  });
  console.log("✅ Hero content");

  // ── 8. Gallery Sections ──────────────────────────────────
  const gallerySections = [
    { id: "gs-live",    title: "Live Shows",       slug: "live-shows",         sortOrder: 1 },
    { id: "gs-studio",  title: "Studio",           slug: "studio",             sortOrder: 2 },
    { id: "gs-bts",     title: "Behind The Scenes", slug: "behind-the-scenes", sortOrder: 3 },
    { id: "gs-press",   title: "Press",            slug: "press",              sortOrder: 4 },
    { id: "gs-portrai", title: "Portraits",        slug: "portraits",          sortOrder: 5 },
  ];

  for (const section of gallerySections) {
    await prisma.gallerySection.upsert({
      where: { id: section.id },
      update: {},
      create: { ...section, isPublished: true },
    });
  }
  console.log(`✅ Gallery sections: ${gallerySections.length} created`);

  // ── 9. Lyric Snippet ─────────────────────────────────────
  await prisma.lyricSnippet.upsert({
    where: { id: "seed-lyric-1" },
    update: {},
    create: {
      id: "seed-lyric-1",
      title: "BOI ST#N",
      body: "Every song is a letter to someone.",
      sortOrder: 1,
      isPublished: true,
    },
  });
  console.log("✅ Lyric snippet");

  // ── 10. Product Categories ───────────────────────────────
  const productCategories = [
    { id: "pc-tshirts",   name: "T-Shirts",    slug: "t-shirts",    sortOrder: 1 },
    { id: "pc-hoodies",   name: "Hoodies",     slug: "hoodies",     sortOrder: 2 },
    { id: "pc-caps",      name: "Caps & Hats", slug: "caps-hats",   sortOrder: 3 },
    { id: "pc-vinyl",     name: "Vinyl & CDs", slug: "vinyl-cds",   sortOrder: 4 },
    { id: "pc-acc",       name: "Accessories", slug: "accessories", sortOrder: 5 },
  ];

  for (const cat of productCategories) {
    await prisma.productCategory.upsert({
      where: { id: cat.id },
      update: {},
      create: { ...cat, isActive: false },
    });
  }
  console.log(`✅ Product categories: ${productCategories.length} (pre-built, inactive)`);

  // ── 11. Site Settings ─────────────────────────────────────
  const siteSettings = [
    { key: "site_name",            value: "BOI ST#N Official",              group: "general",   isPublic: true },
    { key: "site_tagline",         value: "Every song is a letter to someone.", group: "general", isPublic: true },
    { key: "primary_platform",     value: "apple-music",                   group: "streaming", isPublic: true },
    { key: "spotify_embed_url",    value: "https://open.spotify.com/album/5dQC7HZznCLPmj7kNWkzC0", group: "streaming", isPublic: true },
    { key: "apple_music_embed_url", value: "https://music.apple.com/gb/album/storm/1854379719", group: "streaming", isPublic: true },
    { key: "maintenance_mode",     value: false,                           group: "general",   isPublic: false },
    { key: "analytics_enabled",    value: true,                            group: "analytics", isPublic: false },
    { key: "newsletter_enabled",   value: true,                            group: "general",   isPublic: true },
    { key: "merch_enabled",        value: false,                           group: "general",   isPublic: true },
    { key: "fan_accounts_enabled", value: false,                           group: "general",   isPublic: true },
    { key: "seo_default_title",    value: "BOI ST#N | Official Artist Website", group: "seo", isPublic: true },
    { key: "seo_default_description", value: "BOI ST#N is a Nigerian Afrobeats artist. Stream new music on Apple Music, Spotify and more.", group: "seo", isPublic: true },
    { key: "cache_ttl_home",       value: 300,                             group: "cache",     isPublic: false },
    { key: "cache_ttl_releases",   value: 600,                             group: "cache",     isPublic: false },
    { key: "cache_ttl_events",     value: 120,                             group: "cache",     isPublic: false },
  ] as const;

  for (const setting of siteSettings) {
    await prisma.siteSetting.upsert({
      where: { key: setting.key },
      update: { value: setting.value as any },
      create: setting as any,
    });
  }
  console.log(`✅ Site settings: ${siteSettings.length} entries`);

  console.log("\n🎉 Seed complete! BOI ST#N database is ready.\n");
  console.log("📋 Platform registry summary:");
  console.log("   ✅ Apple Music (primary — sortOrder: 1)");
  console.log("   ✅ Spotify, YouTube Music, Boomplay, SoundCloud, Deezer, Tidal, Amazon Music");
  console.log("   ❌ Audiomack — removed\n");
}

// ─── Run ──────────────────────────────────────────────────────

main()
  .then(async () => {
    await prisma.$disconnect();
    await pool.end();
  })
  .catch(async (error) => {
    console.error("❌ Seed failed:", error);
    await prisma.$disconnect();
    await pool.end();
    process.exit(1);
  });

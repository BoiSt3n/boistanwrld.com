# Frontend Integration

The existing static frontend can consume the backend without a rewrite.

## Recommended Boot Flow

1. Render the static cinematic shell immediately.
2. Fetch `GET /api/public/home` after first paint.
3. Update text, releases, gallery, live dates, and platform links.
4. Lazy-load embeds and heavy media only when near viewport.
5. Send analytics in `navigator.sendBeacon` or background `fetch`.

## Animation-Friendly Fetching

Use small, section-specific payloads:

```js
const API_BASE_URL = "http://localhost:4000";

export async function getHomeContent() {
  const response = await fetch(`${API_BASE_URL}/api/public/home`, {
    headers: { Accept: "application/json" },
  });
  return response.json();
}
```

Do not block hero animation on API calls. Use cached static text first, then
hydrate dynamic content.

## Analytics

```js
navigator.sendBeacon(
  `${API_BASE_URL}/api/analytics/events`,
  JSON.stringify({
    type: "STREAM_CLICK",
    entity: "PlatformLink",
    entityId: "spotify",
    path: location.pathname,
  })
);
```

## Platform Links

The frontend platform registry can be replaced with:

```js
const links = await fetch(`${API_BASE_URL}/api/public/platforms`).then((r) => r.json());
window.BOI_PLATFORM_LINKS = links.map((item) => ({
  id: item.platform.toLowerCase().replaceAll("_", "-"),
  label: item.label,
  category: item.category,
  url: item.url,
}));
```

## Media Upload Flow

Admin UI flow:

1. Admin picks file.
2. UI calls `POST /api/media/sign-upload`.
3. Browser uploads directly to Cloudinary.
4. UI calls `POST /api/media/assets` with returned metadata.
5. Admin assigns asset to release, hero, gallery, or live section.

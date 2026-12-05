# Lesson Content and Video Storage

## Recommendation

Keep lesson structure in versioned metadata and video files in object storage behind a CDN.

The application server should never read a large video file from disk and stream the bytes itself. A video delivery request should resolve to a stable CDN URL and the CDN should handle range requests, caching, and bandwidth.

```text
Git lesson manifest
  -> /api/lessons/opening-ranges
  -> videoAssetId
  -> content CDN URL
  -> browser video player
```

## What Goes Where

### Git

Store stable, code-reviewed curriculum data in `web-app/src/lib/lessons/`:

- Lesson slug, version, title, stage, and prerequisites.
- Step order and lesson summaries.
- Decision scenarios and feedback text.
- Tags, duration, and mastery-point values.
- A video asset ID such as `lessons/opening-ranges/v1/range-walkthrough.mp4`.

The lesson manifest is small and changes infrequently. Keeping it in Git gives the project reviewable diffs, repeatable deployments, version history, and zero database reads for the core curriculum.

### Object Storage + CDN

Store raw video, audio, thumbnails, and downloadable lesson assets in an object-storage bucket, for example Cloudflare R2, AWS S3, or Google Cloud Storage. Put a CDN in front of the bucket.

Recommended object path:

```text
lessons/{lesson-slug}/{version}/{asset-name}.{extension}
```

Example:

```text
lessons/opening-ranges/v1/range-walkthrough.mp4
lessons/opening-ranges/v1/range-walkthrough-poster.jpg
lessons/opening-ranges/v1/range-walkthrough.vtt
```

Never place these binaries in PostgreSQL and do not return them through a Next.js route unless they are very small downloads. The database and application runtime should store or serve references, not raw media bytes.

### Database

Add Postgres when lesson management or personalized progress needs durable writes. Store:

- User lesson progress and attempts.
- Completed step and question IDs.
- Scores, review schedules, and bookmarks.
- Published lesson revisions and editorial workflow state if lessons become remotely editable.
- Entitlements needed to decide whether a user may view premium media.

The first backend scaffold defines a `LessonProgressRepository`. Development currently uses an in-memory implementation. Replace it with Postgres after authentication exists; route payloads should remain unchanged.

## Direct Access at Scale

Raw access is not a concern for a small number of videos, but egress behavior still matters.

- Serve public free lessons from a public CDN object path.
- Use immutable versioned names so CDN cache invalidation is rare.
- Use cache headers such as `public, max-age=31536000, immutable` for versioned media.
- Use HLS/DASH for long lessons if adaptive playback becomes necessary; a short MP4 is enough for the MVP.
- Do not proxy video through Next.js, because it consumes application bandwidth and concurrency.
- Do not commit production video binaries into Git once file size or edit frequency becomes inconvenient.

For premium lessons, use a signed, short-lived CDN URL. The server verifies entitlement and returns the signed URL; the browser still downloads bytes directly from the CDN.

```text
Browser -> auth API -> entitlement check -> signed 10-minute URL -> CDN
```

## Environment Configuration

Configure the public content origin through:

```text
POKER_CONTENT_CDN_BASE_URL=https://content.example.com
```

The lesson detail API transforms a stored `videoAssetId` into `videoUrl`. When this variable is absent, `videoUrl` is `null`, which keeps the scaffold usable before production media exists.

## API Shape

- `GET /api/lessons`
  - Lightweight lesson catalog.
  - Safe to cache for several minutes.
- `GET /api/lessons/{slug}`
  - Full versioned lesson manifest.
  - Includes `videoUrl` when a CDN base URL is configured.
- `POST /api/lessons/{slug}/attempt`
  - Evaluates a decision choice on the server.
  - Public lesson responses omit recommendation flags and feedback so the answer key is not exposed.
- `GET /api/lessons/{slug}/progress?learnerId={id}`
  - Development progress read.
  - Replace the development learner ID with an authenticated server-side user ID before launch.
- `POST /api/lessons/{slug}/progress`
  - Validated progress write.
  - Development storage is process-local and must not be used in production.

## Recommended Expansion Order

1. Finish the first lesson using the seeded `opening-ranges` manifest.
2. Upload its media to an object bucket with versioned paths.
3. Configure the CDN environment variable.
4. Add authentication and a Postgres-backed progress repository.
5. Add signed URLs for premium media if required.
6. Add CMS or admin editing only if curriculum volume makes Git-based publishing slow.

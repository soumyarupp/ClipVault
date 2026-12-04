# ClipVault API Documentation

Base URL: `/api`

All authenticated endpoints require the `pvl_token` HTTP-only cookie set by `/api/auth/register` or `/api/auth/login`.

Standard response envelopes:
- Success: `{ "success": true, "data": { ... }, "meta": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`

---

## Authentication

### `POST /api/auth/register`
Creates a user account, creates their default `"Uncategorized"` collection, and sets the `pvl_token` HTTP-only cookie.

**Body:**
```json
{
  "name": "Alex Rivera",
  "email": "alex@example.com",
  "password": "strongpassword123"
}
```
**Responses:** `201 Created` (`{ user }`), `400 VALIDATION_ERROR`, `409 EMAIL_IN_USE`

### `POST /api/auth/login`
Authenticates user credentials and sets `pvl_token`.

**Body:** `{ "email": "alex@example.com", "password": "strongpassword123" }`  
**Responses:** `200 OK` (`{ user }`), `401 INVALID_CREDENTIALS`

### `POST /api/auth/logout`
Clears `pvl_token`.  
**Responses:** `200 OK`

### `GET /api/auth/me` *(Auth required)*
Returns the currently authenticated user.  
**Responses:** `200 OK` (`{ user }`), `401 UNAUTHORIZED`

### `PATCH /api/auth/me` *(Auth required)*
Updates `name` or `themePreference` (`"light" | "dark" | "system"`).

---

## Collections *(Auth required)*

### `GET /api/collections`
Lists all collections belonging to the current user with `videoCount` per collection. Ensures `"Uncategorized"` exists.

### `POST /api/collections`
**Body:** `{ "name": "System Design", "description": "Architecture talks" }`  
**Responses:** `201 Created`, `409 DUPLICATE_COLLECTION`

### `PATCH /api/collections/:id`
Renames or updates description (default `"Uncategorized"` collection cannot be renamed).

### `DELETE /api/collections/:id`
Deletes a custom collection and reassigns all its videos to `"Uncategorized"`. Returns `{ deletedId, reassignedVideos, fallbackCollectionId }`.

---

## Videos & Metadata *(Auth required)*

### `POST /api/videos/metadata`
Validates a URL (SSRF-safe), detects platform (`youtube`, `vimeo`, `other`), normalizes URL, checks user duplicates, and fetches metadata via YouTube Data API v3 (when `YOUTUBE_API_KEY` is configured) with automatic oEmbed fallback.

**Body:** `{ "url": "https://youtu.be/dQw4w9WgXcQ" }`  
**Response `200 OK`:**
```json
{
  "success": true,
  "data": {
    "metadata": {
      "originalUrl": "https://youtu.be/dQw4w9WgXcQ",
      "normalizedUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "platform": "youtube",
      "videoId": "dQw4w9WgXcQ",
      "metadataSupported": true,
      "metadataSource": "oembed",
      "title": "...",
      "creator": "...",
      "thumbnailUrl": "...",
      "duration": null,
      "notice": "...",
      "duplicate": { "exists": false }
    }
  }
}
```

### `GET /api/videos/stats`
Returns Dashboard summary counts (`totalVideos`, `completedVideos`, `currentlyWatchingVideos`, `notStartedVideos`, `favoriteVideos`) plus `recentlyAdded` and `recentlyWatched` lists.

### `POST /api/videos`
Saves a video to the user's private library.

**Body:**
```json
{
  "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "title": "Video Title",
  "thumbnailUrl": "https://...",
  "creator": "Channel",
  "duration": 212,
  "platform": "youtube",
  "collectionId": "<optional-collection-id>",
  "tags": ["react", "frontend"],
  "watchStatus": "Not Started",
  "progress": 0,
  "isFavorite": false
}
```
**Responses:** `201 Created`, `409 DUPLICATE_VIDEO`

### `GET /api/videos`
Paginated video discovery with combined filters.

**Query Params:**
- `search` — case-insensitive match against `title`, `tags`, and `creator`
- `collectionId` — filter by collection ObjectId
- `tags` — comma-separated list (matches videos containing all specified tags)
- `watchStatus` — `Not Started` | `Currently Watching` | `Completed`
- `favorite` — `true` | `false`
- `platform` — `youtube` | `vimeo` | `dailymotion` | `loom` | `streamable` | `ted` | `direct` | `other`
- `sort` — `newest` | `oldest` | `title` | `recentlyUpdated` | `recentlyWatched`
- `page` — page number (default `1`)
- `limit` — page size (default `12`, max `100`)

### `GET /api/videos/:id`
Returns a single video owned by the current user (includes populated collection and embedded `notes`).

### `PATCH /api/videos/:id`
Updates `title`, `collectionId`, `tags` (auto-deduplicated), `watchStatus`, `progress`, `lastPositionSeconds`, or `isFavorite`.

### `DELETE /api/videos/:id`
Deletes a video owned by the current user.

---

## Personal Notes *(Auth required)*

### `POST /api/videos/:id/notes`
**Body:** `{ "content": "Important section", "timestampSeconds": 145 }`  
**Responses:** `201 Created` (`{ note }`)

### `PATCH /api/videos/:id/notes/:noteId`
**Body:** `{ "content": "Updated note", "timestampSeconds": 160 }`

### `DELETE /api/videos/:id/notes/:noteId`
Deletes a specific note from a video owned by the user.

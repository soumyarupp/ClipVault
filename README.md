# ClipVault — Personal Video Library

A full-stack personal video library built with **React (Vite)**, **Node.js**, **Express**, and **MongoDB Atlas (Mongoose)**.

Save video links from YouTube, Vimeo, or around the web, automatically extract metadata, organize into collections and tags, track watch progress, and write timestamped personal notes inside your own private account.

---

## Implemented Features

1. **Search, Filtering, Sorting & Pagination**
   - Debounced search across video titles, tags, and creators.
   - Combined backend filtering by collection, multiple tags, watch status, and favorites.
   - Sorting by newest, oldest, title (A–Z), and recently updated.
   - One-click Clear Filters button and paginated results.
2. **Collections & Deduplicated Tags**
   - Default `"Uncategorized"` collection automatically created per user (protected from rename/deletion).
   - Create, rename, and delete custom collections (deleting moves videos safely to `"Uncategorized"`).
   - Live video counts per collection.
   - Case-insensitive deduplicated tags displayed on video cards and clickable to filter.
3. **Automatic Metadata Extraction & Duplicate Detection**
   - Validates URLs with strict SSRF protection (blocks private/loopback/metadata IPs, unsafe schemes, non-standard ports).
   - Supports automatic metadata & previews for **YouTube**, **Vimeo**, **Dailymotion**, **Loom**, **Streamable**, **TED**, and **direct video files** (`.mp4`, `.webm`, `.ogg`, `.mov`, `.m4v`), plus URL-slug title suggestions, domain preview cards, and optional custom thumbnail URLs for other websites.
   - Normalizes URLs and detects per-user duplicates (`409 Conflict`).
   - Uses **YouTube Data API v3** when `YOUTUBE_API_KEY` is configured, and gracefully falls back to **YouTube oEmbed** (or manual entry) when the key is missing, quota-limited, or a video is unavailable.
   - Never downloads or rehosts video files.
4. **Watch Progress & Timestamped Notes**
   - Watch statuses: `Not Started`, `Currently Watching`, `Completed`.
   - Embedded YouTube IFrame Player API integration saves playback position automatically and supports clicking note timestamps to seek directly.
   - Honest handling of external websites: manual progress slider and status controls without falsely claiming playback tracking on external domains.
   - Add, edit, and delete personal notes with optional `mm:ss` / `hh:mm:ss` timestamps.
5. **Authentication & Private Libraries**
   - Registration, login, logout, and session check using `bcrypt` password hashing and `HTTP-only` JWT cookies.
   - Ownership enforced on every video, collection, and note endpoint.
   - Rate limiting on API, auth, and metadata routes.
6. **Modern Responsive UI**
   - Pages: Dashboard, All Videos, Collections, Video Details, Login, Register, User Settings.
   - Dark & Light theme toggle, skeleton loaders, empty states, and confirmation dialogs for destructive actions.

---

## Database Schemas & Indexes

- **`User`**: `name`, `email` (unique, lowercase), `passwordHash` (`select: false`), `themePreference`, `createdAt`, `updatedAt`.
- **`Collection`**: `userId` (indexed), `name`, `nameNormalized` (unique per user `{ userId, nameNormalized }`), `description`, `isDefault`, `createdAt`, `updatedAt`.
- **`Video`**: `userId`, `originalUrl`, `normalizedUrl`, `platform`, `videoId`, `title`, `thumbnailUrl`, `creator`, `duration`, `collectionId`, `tags` (deduplicated), `watchStatus`, `progress`, `lastPositionSeconds`, `lastWatchedAt`, `isFavorite`, `notes` (`content`, `timestampSeconds`, timestamps), `createdAt`, `updatedAt`.
  - Indexes: `{ userId, normalizedUrl }` (unique duplicate guard), `{ userId, collectionId }`, `{ userId, tags }`, `{ userId, watchStatus }`, `{ userId, isFavorite }`, `{ userId, createdAt: -1 }`, `{ userId, updatedAt: -1 }`, `{ userId, lastWatchedAt: -1 }`, `{ userId, title }`, and text index `{ title: 'text', tags: 'text' }`.

Full API reference: [docs/API.md](./docs/API.md).

---

## Setup & Installation

### 1. Prerequisites
- Node.js `v20+` (tested on `v24.6.0`) and npm
- A **MongoDB Atlas** cluster connection string (`MONGODB_URI`)
- Optional: A **YouTube Data API v3** key (`YOUTUBE_API_KEY`) for video duration extraction (works without it via YouTube oEmbed fallback)

### 2. Install Dependencies
```bash
npm run install:all
```

### 3. Configure Environment Variables
Copy the example env files:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Edit `server/.env` and set:
- `MONGODB_URI` to your MongoDB Atlas SRV string (make sure your IP is allowed in MongoDB Atlas Network Access).
- `JWT_SECRET` to a strong random secret (`openssl rand -hex 32`).
- `YOUTUBE_API_KEY` (optional).

### 4. Run in Development
Runs Express API on `http://localhost:5001` and Vite React dev server on `http://localhost:5173`:
```bash
npm run dev
```

### 5. Load the Chrome Extension (Optional — Save Any Webpage with Preview)
To capture titles and preview thumbnails directly from pages you are viewing in Chrome/Brave/Edge (including sites that block server-side metadata fetchers):
1. Open `chrome://extensions` in your browser and enable **Developer mode** (top right).
2. Click **Load unpacked** and select the [`extension/`](./extension) folder in this project.
3. Open any video webpage, click the **Save to ClipVault** extension icon, and click **Save to ClipVault** (it defaults to `http://localhost:5173`, configurable under **Server**).

---

## Testing

The backend includes unit tests (URL normalization, SSRF blocking, ISO duration parsing, YouTube API & oEmbed fallback) and full HTTP integration tests against an isolated MongoDB instance (`mongodb-memory-server`):

```bash
npm test
```

Build the frontend production bundle to verify client compilation:
```bash
npm run build
```

---

## Deployment Instructions

1. **Build the client:**
   ```bash
   npm run build
   ```
   When `NODE_ENV=production` and `client/dist` exists, the Express server (`server/src/app.js`) automatically serves the built React app and handles client-side routing fallback.
2. **Configure Production Environment Variables** on your host (Render, Railway, Fly.io, Heroku, or VPS):
   - `NODE_ENV=production`
   - `PORT=5001` (or platform-provided port)
   - `MONGODB_URI=<your MongoDB Atlas production URI>`
   - `JWT_SECRET=<strong 64+ char secret>`
   - `CLIENT_URL=https://your-domain.com`
   - `COOKIE_SECURE=true` (when served over HTTPS; set `sameSite: 'none'` automatically if cross-origin, or host frontend + backend on the same origin)
   - `YOUTUBE_API_KEY=<optional>`
3. **Start the server:**
   ```bash
   npm start
   ```

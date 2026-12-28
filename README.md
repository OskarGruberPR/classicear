# ClassicEar — The Classical Music Quiz

ClassicEar is a shared-screen classical music quiz for one to eight players. Play prepared playlists with Spotify or use the timeline game with demo and local audio.

## Run locally

Use Node.js 24 and npm. The offline demo needs no Spotify configuration. For quiz playback, configure the Spotify host as described below.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173/. For the checks:

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
npm run preview
```

The engine in `src/game` has no React dependency. `src/data` contains demo data, validated local imports and browser persistence. `src/providers/spotify` contains the gated browser authorization flow and token management.

## Play

Choose **Start playing** and then **Play quiz**. Sign in with Spotify if needed. Choose a prepared playlist (ClassicEar 1.0 by default), a mode and the number of pieces. A piece is drawn only once per game, including alternate recordings with the same composer and title. The five questions cover period, composer, work type, piece and composition year in that order.

In **Solo** and **Take turns**, listen and choose one of four cards. The first choice is final. A green check shows the correct answer immediately, and a red cross marks an incorrect selection. Each correct answer earns one point. Review the answers after each piece and pass the device to the next player if taking turns.

In **Duel**, sit opposite each other with one phone between you. Both players hear the same piece and see the same four cards, rotated 180° for the player at the top. Each player gets one tap per question. The first correct tap wins the point. If one player misses, the other can still answer. If both miss, neither scores.

After reviewing the last piece, choose **Show final scores** to see the total and a chart of points per question across all pieces. In multiplayer, select a name on the leaderboard to see that player's chart. **Play again** starts a fresh game with the same settings. **New game** returns to quiz setup.

The quiz uses complete works from the playlist JSON. Wrong answers favor other composers of the same period and pieces by the same composer or of the same period and type. Missing alternatives come from the remaining playlist, then [supplemental options](assets/quiz-options.json) when there are fewer than four distinct choices. Wrong years use a normal distribution centered on the composition year with a standard deviation of 50 years. Duplicates and future dates are discarded.

### Import a playlist

Select **Import playlist** and sign in with Spotify. Choose a playlist you own or paste a Spotify playlist link your account can access. Select **Prepare playlist** and leave the page open. You can stop early to review the results so far. Check the suggestions, fill in missing fields and choose **Save and play**. Only complete pieces enter the quiz.

The browser sends one recording code (ISRC) at a time to the metadata Worker. The request body contains no playlist name, Spotify IDs or credentials. The Worker looks up the work in MusicBrainz and checks Wikidata for missing dates. If a recording has no code, a date is uncertain or the service is offline, you can enter details or load a CSV or JSON file. The quiz itself needs no live metadata requests.

Saved imports and corrections are available in this browser under the same Spotify account. Import the playlist again to pick up new tracks and reuse saved entries. Settings can clear imports across all accounts on the device. Imports never write to the project or the public build.

### Timeline and demo

In **Play quiz**, expand **Timeline and demo**. Select a music source, enter 1–8 unique names, choose a target and difficulty, and start. Each player receives a starting card. Select a plus button to choose the insertion point and lock the answer. Expert adds a year answer; Legend also requires the exact normalized artist and title. Equal years may be placed on either side of other cards with that year. Incorrect guesses consume a track. The game ends when someone reaches the target or the pool is exhausted. Demo and local games can be resumed from Home after refresh. Spotify game contents are kept only in memory and cannot be resumed after a refresh.

The demo is a gameplay test, **not a historical music quiz**: all 24 names and years are fictional. Its audio consists of overlapping eight-second excerpts from a single original generated 60-second suite, so they are not 24 distinct songs and cannot teach players actual release years. It is included to exercise offline playback and game flow.

## Local music

Select Your own music and import a UTF-8 CSV or JSON file, then choose the matching audio files. Each row needs `title`, `artist`, `filename` and at least one of `release_year` or `composition_year` (integers from 1000 to 2100). Filenames must be unique and match the selected audio files exactly, including case. Example files are in `public/demo/example.csv` and `public/demo/example.json`; the example audio filenames are illustrative, not included files. You can edit years on the import screen; the resulting playlist and corrections are saved locally. Check release years yourself: album dates can refer to reissues or compilations. Re-select files if playback reports a missing file. Audio is stored in this browser's IndexedDB and is never uploaded by the app. Storage quota and eviction depend on the browser.

## Classical music

Choose **Composition year** when reviewing a local or Spotify playlist. Enter the year of the work or movement. Tracks without that year are skipped. The timeline and exact answers use this choice for the whole game, including rematches. The release year is kept separately. The **Classic** difficulty still means that only the position is scored.

Use **Edit work details** to change the piece, composer, period and work type. These four optional fields and the composition year appear together after the guess. They do not change the required title or artist in Legend. The timeline displays the piece and composer when available. Local edits are saved in this browser. Edits in the Spotify timeline last for the current session. The playlist import screen saves reviewed quiz entries in this browser.

Spotify supplies an album date. When a recording code is available, the MusicBrainz link opens a lookup by ISRC in a new tab. You can import the work details from a UTF-8 CSV or JSON array. Match the exact track title and optionally a credited artist (case insensitive). Missing or ambiguous matches leave existing values unchanged. Conflicting values for the same recording reject the import. A year-only import preserves other details. Local files also support the columns `piece`, `composer`, `era` and `piece_type`.

```csv
title,piece,composer,composition_year,era,piece_type
"The Planets, Op. 32: I. Mars, the Bringer of War","The Planets, op. 32 · I. Mars, the Bringer of War",Gustav Holst,1914,Moderne,Orchestersuite
```

The example uses the [Berlin Philharmonic's dating of Mars](https://www.berliner-philharmoniker.de/en/programme-notes/gustav-holst-the-planets/).

### Prepare public playlists before playing

The job reads the work title and composer relationships from MusicBrainz. It recognizes common work types from the type or title. Missing composer and type values stay blank. Approximate period suggestions use broad year ranges and carry an ≈ prefix. Reviewed period labels are editorial choices and can be changed.

The quiz uses prepared Spotify track IDs for playback. The optional timeline game fetches the current Spotify playlist. It joins composition years by playlist ID and track ID, so shuffling the playlist does not move a year to another track. When matches exist, the review opens in **Composition year** mode. New or unmatched recordings stay blank in this mode.

Each public game playlist has one JSON file in [assets/playlists/public](assets/playlists/public). Its filename is the Spotify playlist ID. It contains the ID, display name and a `tracks` object keyed by Spotify track ID. See [ClassicEar 1.0](assets/playlists/public/5Qzl6GyEPtMWOky2XPmYty.json). Its Foundry-generated work details and quiz facts are suggestions that still require review. The app discovers these files at build time and sorts the playlists by name. The offline demo uses [assets/demo.json](assets/demo.json).

1. In the server's environment or local ignored `.env`, set `SPOTIFY_CLIENT_ID` (defaults to `VITE_SPOTIFY_CLIENT_ID`) and `SPOTIFY_CLIENT_SECRET`. Keep the secret out of all `VITE_` variables. The default `SPOTIFY_MARKET` is `DE`. Set `METADATA_USER_AGENT` to an application name, version and contact URL for hosted runs.
2. Run the job with a playlist URL or ID. On first use it obtains the display name from Spotify and creates the file. Subsequent runs preserve the display name and reviewed entries. To provide a reviewed CSV, add `--review` as shown below.
3. Run `npm run prepare:playlists` without arguments to update all files in that folder. Each file is replaced atomically once its playlist is ready. A failure leaves that playlist's previous file intact.
4. Keep the generated files in the repository and rebuild. To remove a preset, remove its JSON file and rebuild. Files left by older local imports directly under `assets/playlists/` are ignored by Git, the preparation command and the build. Only place intentionally public files in `assets/playlists/public/`.

```sh
npm run prepare:playlists -- --playlist "https://open.spotify.com/playlist/5Qzl6GyEPtMWOky2XPmYty"
npm run prepare:playlists -- --playlist 5Qzl6GyEPtMWOky2XPmYty --review assets/review.csv
```

Replace `assets/review.csv` with your own review file. The job reads public playlists with [Spotify client credentials](https://developer.spotify.com/personal/documentation/web-api/concepts/client-credentials-flow). For new tracks, it sends the ISRC to [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API), follows the performance relationship to one work and reads composer dates. Where dates are absent it queries Wikidata by [work ID](https://www.wikidata.org/wiki/Property:P435) for [inception](https://www.wikidata.org/wiki/Property:P571) at year precision or finer. Multiple works, date ranges and missing years are logged for review. Automatic results are suggestions. Use `npm run prepare:playlists -- --refresh` to recompute automatic results. Reviewed entries take priority even during refresh.

To compare the data returned by Spotify, MusicBrainz and Wikidata without changing the prepared playlist, run:

```sh
npm run analyze:playlist -- --playlist 5Qzl6GyEPtMWOky2XPmYty --output assets/analysis/5Qzl6GyEPtMWOky2XPmYty.json
```

The report records each eligible unique track, all associated MusicBrainz works, and the Wikidata results for each work, including ambiguous matches and technical errors. Spotify's album release year is not a composition year. The JSON is updated after each track; rerun the same command to resume and retry failed lookups, or add `--refresh` to start over. A report marked `completed_with_errors` needs another run to retry unavailable services. The job uses the same credentials and request pacing as the preparation job.

To prepare a public quiz playlist solely with the configured Microsoft Foundry research agent, sign in with Azure CLI (`az login`) and run:

```sh
npm run prepare:foundry -- --playlist 5Qzl6GyEPtMWOky2XPmYty --concurrency 12
```

The job also requires the Spotify client credentials above. It defaults to the `classicear-research-metadata` agent, version `2`, in the ClassicEar Foundry project; set `FOUNDRY_PROJECT_ENDPOINT`, `FOUNDRY_AGENT_NAME` and `FOUNDRY_AGENT_VERSION` to use another project or agent. `--concurrency` accepts 1–32 simultaneous requests; request starts are spaced out and all workers pause together on a rate limit. Foundry and its search tools can incur usage charges. A JSON report is saved after every track under `assets/analysis/`; repeat the command to resume failed or unfinished requests, or pass `--refresh` to start over. After all requests succeed, the public playlist JSON is atomically replaced with entries that have all quiz fields. Results carry `source: foundry` and are unreviewed agent suggestions, not verified historical facts. The report retains incomplete answers and search output for review.

To enable preparation during GitHub Pages builds, set the repository variable `PREPARE_PLAYLISTS=true` and Actions secrets `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. The workflow also uploads the resulting JSON files as the `prepared-playlists` artifact. It does not commit changes. Without this setting the build uses the checked-in files. Spotify host sign-in and playback have separate browser configuration.

## Spotify games and host sign-in

With the default configuration the UI makes no Spotify request. The project owner has confirmed written permission for the intended Spotify use in this workspace. Anyone deploying their own version must independently obtain the required permission: a client ID, environment flag, Premium account, account consent, or allowlist entry does not grant game-use permission.

The host signs in using Spotify's Authorization Code with PKCE flow; no ClassicEar account or client secret is needed. The app creates an S256 challenge, stores a short-lived state/verifier transaction in session storage, removes callback parameters from browser history, exchanges the code, and validates the account using `GET /v1/me` before displaying its name. When the approved game is enabled, sign-in requests `playlist-read-private`, `streaming`, `user-read-email`, `user-read-private` and `user-modify-playback-state`. Spotify's [Web Playback SDK guide](https://developer.spotify.com/personal/documentation/web-playback-sdk/howtos/web-app-player) lists the two account scopes for its player; ClassicEar itself does not read or store the user's email address. Spotify's Personal API documentation says Personal profiles do not return email or subscription data. An existing session must reconnect if the expanded scopes have not been granted. This is a Spotify account connection for the host, not a standards-based OpenID Connect identity provider for third-party applications.

Access tokens stay in memory. The refresh token is stored separately in `sessionStorage` to restore the host's session when the same tab reloads, and is deleted on disconnect. Closing the tab normally ends that session, although browser session restoration or duplicating a tab can preserve a copy. Scripts or malicious browser extensions with access to this origin may read session storage, including refresh tokens. Refresh requests are deduplicated within the current tab; copied sessions in other tabs are not coordinated and may need reauthorization after token rotation. A revoked or expired refresh token requires signing in again; transient network and server errors do not automatically discard it. Spotify documents that refresh-token lifetime can be limited to six months. The Spotify card has a manual refresh button, and `useSpotifyAuth()` exposes the session and token operations to other screens.

For the optional timeline, expand **Timeline and demo**, choose **Choose Spotify playlist**, select a playlist and review its track years before proceeding to player setup. Spotify album dates may refer to a reissue, compilation or deluxe edition; they are not verified original song years. Correct them for the current game if needed. Local-only tracks, duplicates, restricted items, episodes and records with missing years are excluded. The browser keeps the host’s live Spotify playlist, session edits and active game in memory. Select another source or reconnect if the playlist, account, app tier or playback device is unavailable.

**Game playlists** appears above the host's Spotify library and includes [ClassicEar 1.0](https://open.spotify.com/playlist/5Qzl6GyEPtMWOky2XPmYty). To add another public playlist, [generate its JSON file](#prepare-public-playlists-before-playing). These names and IDs are public in the build. Search covers both groups and each playlist appears once. Selecting a playlist fetches its current tracks with the host's Spotify permissions, even if the library failed to load.

Playback uses Spotify's official Web Playback SDK and a browser Spotify Connect device. The host needs an eligible Spotify Premium account and a supported browser. The other players need no accounts. Spotify or operating-system controls can still reveal track information. This workspace's owner has confirmed written permission covering both gameplay playback and hiding mystery-track metadata. Do not enable this mode in another deployment unless that deployment has its own applicable permission, including these exceptions. Automated tests use mocked responses and a mocked SDK. The public ClassicEar 1.0 playlist was also checked against the live Spotify API for Germany using app credentials. Playback with a live Premium account remains unverified.

The quiz prepares the player during setup and starts the piece automatically with the first question of each round. **Next question** keeps the music playing or resumes it after a pause. The music stops for the review. If the browser blocks playback, select **Try again**.

The timeline setup waits for the Spotify player to become ready. If the SDK rejects its access token, ClassicEar refreshes it and retries the player once. If that still fails, use **Retry player** and check that the Spotify app has Web Playback SDK access, the `streaming` permission was granted, and the same Spotify account has Premium. A temporary network error does not automatically mean the Spotify login has expired. If Spotify reports that the authorization was revoked or expired, reconnect through the Spotify card. Re-entering the playlist may be necessary because its contents and the game are deliberately not persisted.

If Spotify cannot find the browser device, ClassicEar retries the same piece up to three times with increasing delays. It first gives the current device time to register, then reconnects if Spotify still cannot find it. When Spotify reports no active device, ClassicEar requests a transfer to its own browser player using `play: false`. An unavailable track does not trigger a device transfer. If playback still fails, **Try again** keeps the current question or timeline selection. Reloading the tab discards the Spotify game. See Spotify’s [device ID guidance](https://developer.spotify.com/personal/documentation/web-api/reference/get-a-users-available-devices) and [transfer behavior](https://developer.spotify.com/personal/documentation/web-api/reference/transfer-a-users-playback).

Create or open your app in the [developer dashboard](https://developer.spotify.com/dashboard), then register the exact redirect URI: `http://127.0.0.1:5173/` for the supplied local server, and `https://oskargruberpr.github.io/classicear/` for a repository named `classicear`. Change the latter to the actual owner and repository. Use HTTPS for deployed sites, an explicit loopback IP for local HTTP, and register the static entry URL rather than a hash route. Copy `.env.example` to `.env`; enter the app's public `VITE_SPOTIFY_CLIENT_ID`, set the exact `VITE_SPOTIFY_REDIRECT_URI`, and set `VITE_SPOTIFY_ENABLED`, `VITE_SPOTIFY_APPROVAL_CONFIRMED`, `VITE_SPOTIFY_GAME_APPROVED` and `VITE_SPOTIFY_MYSTERY_METADATA_APPROVED` to `true` only after confirming the applicable written permission. Environment flags do not themselves establish permission. Restart Vite after editing. For GitHub Pages, configure the same six public `VITE_SPOTIFY_*` values as Actions repository variables. Use the deployed redirect URI. Client IDs are public; never put a client secret or tokens in frontend code or Git. Add other hosts to User Management if the app's access tier requires it. Verify the then-current [policy](https://developer.spotify.com/policy), account tier and permitted playback/display rules. Remove access from [Spotify account apps](https://www.spotify.com/account/apps/) to revoke consent; disconnecting from this app alone does not revoke it.

## Offline and installation

The production build includes a service worker, manifest, app icons and the demo audio in the precache. Visit the deployed app once online before using it offline. Browsers may offer Install from their menu; on iOS use Safari’s Share → Add to Home Screen. Local files depend on the browser retaining IndexedDB. The service worker does not cache Spotify audio or API responses. Automatic service-worker updates are enabled; there is no update prompt yet.

## Deploy

The [Pages workflow](.github/workflows/deploy.yml) runs on pushes to `main` or via **Run workflow**. Enable **GitHub Actions** as the Pages source. The Vite base path is `/<repository-name>/` for a project site. For a root site, set it to `/`.

### Enable automatic metadata lookup

Local development and preview use the same lookup code through Vite on loopback. Leave `VITE_METADATA_WORKER_URL` empty and run `npm run dev`. For the public site, deploy the [Cloudflare Worker](worker/index.ts) with the Pages workflow.

1. In Cloudflare, configure a workers.dev subdomain and create an API token with permission to deploy Workers to the target account. See [Cloudflare's GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).
2. In GitHub, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as Actions secrets. Set the Actions variable `DEPLOY_METADATA_WORKER=true` and the [Spotify variables](#spotify-games-and-host-sign-in). The public `VITE_SPOTIFY_REDIRECT_URI` must point to the deployed app. Its origin is used for CORS.
3. Run **Deploy to GitHub Pages**. The workflow deploys `trackback-metadata` and uses the resulting URL for the site build. To use an existing Worker instead, leave `DEPLOY_METADATA_WORKER` unset and set the Actions variable `VITE_METADATA_WORKER_URL` to its HTTPS base URL. Without either option, the public site still supports manual review and file import.

For a separate Worker deployment, use `npm run worker:deploy -- --var SITE_URL:https://oskargruberpr.github.io/classicear/` after signing in with Wrangler. Set the full site URL to identify your application to the metadata services. To test the Worker locally, use `npm run worker:dev` and point Vite at `http://127.0.0.1:8787` with `VITE_METADATA_WORKER_URL`. The default allowed origin for this test is `http://127.0.0.1:5173`. Run `npm run worker:deploy -- --dry-run` to check bundling without publishing.

The endpoint accepts `POST /lookup` with a single 12-character ISRC as plain text. A per-IP limit and a single named Durable Object coordinate concurrent requests. It keeps a bounded in-memory cache of public lookup responses. No playlist or account database is required.

## Privacy and data

Language, local playlist metadata and an active demo or local game are saved in LocalStorage; selected audio is stored in IndexedDB. The build includes the configured public playlist names, IDs, prepared track IDs, composition years and their sources. For saved Spotify imports, LocalStorage contains the account ID in the key and the playlist ID, name, playable track IDs and work details in the value. The account filter separates entries in the UI. Other people with access to the browser profile can inspect its storage. The full library and active Spotify game stay in memory. Data remains on the device unless the browser syncs or backs up its own data. Settings has a clear-data control; browser site-data controls can also remove everything. There is no analytics or advertising SDK. The static host still receives normal web requests and has its own privacy policy. Do not import audio you lack the right to use. Spotify tokens are not stored in game snapshots; the app transmits them to Spotify when needed for authorization and API requests. Do not treat browser storage as safe against malicious scripts or extensions.

## Known gaps

- Demo excerpts overlap and use invented dates; a real playable collection of distinct, appropriately licensed tracks is still needed.
- Spotify gameplay has only been verified with mock transports and a mock SDK, not a live Premium account. Device registration, entitlement, browser behavior and permitted playback need a manual live test. Active Spotify games and unsaved review edits cannot be resumed after refresh.
- There is no shared provider interface yet, settings import/export, completed-game history, timer, configurable playback duration, player color picker, install button, or explicit update notification. Local import does not preflight file availability or export corrections. Local-file recovery requires returning to the import screen.
- Translations cover the main flow but some labels remain English. Accessibility and offline behavior have not been independently audited. The PWA has not been tested on iOS or Android hardware.
- Results show card counts and correct/incorrect totals, but not all requested statistics or final timelines. Game snapshots use a validated LocalStorage schema rather than IndexedDB migrations. The current UI does not use a router.
- Automated coverage is useful but does not cover every required edge case or every browser. Check `npm audit`; some development-only transitive advisories may remain.

## Assets and licensing

Original app code is MIT licensed; see `LICENSE`. `public/demo/suite.wav` was generated specifically for this project using OpenAI Sound on 2026-12-26. The fictional metadata and original ClassicEar SVG/PNG icons were created for this project. `public/spotify/logo-white.svg` is Spotify's official logo from its [design resources](https://developer.spotify.com/personal/documentation/design) and is subject to Spotify's branding terms, not the MIT license. No commercial recording is bundled or cached. Third-party dependencies retain their respective licenses; inspect `node_modules/*/LICENSE` after installation and `package-lock.json` for exact versions. User-imported files remain the user's responsibility.

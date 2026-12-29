# Open a shared revision in Litescape Desktop

The receiver is disabled in this build. Keep Download available in the browser. Before enabling Open in Litescape, the pinned service at `https://cloud.litescapemc.com` must support the exact revision HEAD check, and we need a compatible packaged Desktop release and a check of first and running launches through the operating system on each supported platform. No link, preference, environment variable or page chooses a service.

## Handoff

The browser checks the displayed revision after the user chooses Open in Litescape. A successful dispatch does not prove that a compatible app is installed. If nothing opens, use Download.

Desktop accepts exactly `litescape://open/<id>/<key>`, matched before decoding. The public build ID has 16 characters and the public revision key has 32, all from `[a-z2-7]`. They identify a snapshot and grant no management access. Anyone can send an activation. Keep `litescape://open?port=8724` for a local game.

| Synthetic input                                                                           | Result               |
| ----------------------------------------------------------------------------------------- | -------------------- |
| `litescape://open/abcdefghijklmnop/abcdefghijklmnopqrstuvwxyz234567`                      | Check this pair only |
| Same URI with a slash, query, fragment, escape, whitespace, port, userinfo or case change | Reject               |
| Same build replaced, even with identical bytes                                            | Reject the old key   |

1. On the pinned service, fetch `GET /<id>/file/<key>`. This consumes a view. Require 200, `application/octet-stream`, `attachment; filename="<id>.<extension>"` with `schem`, `litematic` or `nbt`, and exactly the advertised 1–5,242,880 bytes.
2. Immediately before passing the bytes to the bundled viewer, check `HEAD /<id>/v/<key>` for 200 and `text/html; charset=utf-8`. Both requests omit credentials, bypass caches, reject redirects and share a 15-second deadline.
3. If either request fails, go back to the browser and inspect the shared link again. Never substitute the current version. The viewer opens in a separate, in-memory session without access to local schematic or test server APIs. Revocation cannot take back data already delivered.

During startup, Desktop opens distinct pairs in order. Repeated deliveries of the same pair before startup finishes count as one request. After startup, each attempt makes a fresh check. Up to four Cloud windows can be open at once. When all four are open, Desktop asks you to close one and retry any remaining links, without fetching those files.

Notes and material checks last until you close their window. Reload view requests the exact pair again. If the request fails, the previous view stays open with its notes and checks. Overlapping requests in one window share one in-flight check. Only the latest request receives the result. A later retry makes a new request. To inspect a replacement, return to the shared link in your browser.

Reload, Force Reload and language changes also check the exact revision before replacing the document. Desktop returns the verified file in the private page, which consumes it once. A refused navigation returns no content, leaving the previous page active. Try again repeats the request for the same revision. The viewer uses its selected language for recovery and storage guidance. HTML export reads a separate clean copy of the viewer template.

## Verification

Run `node --test desktop/cloud.test.mjs desktop/windows.test.mjs` with Node 24. The receiver tests enable an isolated module copy and intercept all responses. For a joint check use a disposable local Cloud fixture, map only the pinned origin to its loopback Worker in the test harness and enable only the isolated build. An older service returning an HTML 404 on the version check must refuse the handoff. Use a fresh Desktop profile and the same URI on the baseline and candidate. Try a running launch with a different build and an unsaved draft in the first viewer. Repeat with the original replaced between GET and HEAD, then with a hidden build. Confirm the first view survives and no local file appears.

In the first window, pin a note and check off a material. Choose Reload view once while online and again with the test connection offline. Confirm the original view, note and check remain usable alongside the recovery message. With the connection restored, delay one version check and reload again. Both requests should share one GET and HEAD. The latest view should open without an error.

In the same window switch from English to 简体中文 and back. Try View → Reload and Force Reload offline and after revocation. Check the note, material tick, localized alert and controls after each refusal. Retry a failed language switch after reconnecting. Export a web page and check that the source contains no private session metadata.

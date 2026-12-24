# Two players on a dedicated server

Use JDK 25 and Node 24 from the repository root. As with the production test, running this accepts the Minecraft EULA for a disposable server. The game needs a display. On headless Linux install Xvfb and Mesa and prefix the Node command with `xvfb-run -a`.

```sh
./gradlew :26.3:prepareMultiplayer --configure-on-demand --no-configuration-cache --init-script .github/ci.init.gradle --init-script journeys/multiplayer.init.gradle --warning-mode=fail
node journeys/multiplayer.mjs
```

Run both commands after a code change. Gradle prepares the release jar, a test-only client input mod, and the same game files as the production test. The Node script launches two Minecraft clients and one dedicated server on loopback. It uses separate homes in a temporary directory, an allowlist of two offline players, and starts both players without operator privileges.

The owner creates a four-block Litematica placement and shares it with the builder. Both viewers must agree when the builder places one block. A restart of all three processes must keep the grant, progress and builder credit. After revocation the builder must lose both the list entry and direct access to the previously opened copy. A failed run prints the ends of the logs before removing its temporary files.

On GitHub this runs on a hosted Ubuntu runner after relevant changes land on main. Same-repository PRs changing the multiplayer script or its claim demo also run this journey. Two isolated browser windows connect to the separate game clients. The claim-demo artifact contains one recording per player showing a claim, a private tick, a release and a handoff. The journey also races two requests, rejects a release by the other builder and checks reconnect and revoked access. For packaged desktop and browser checks see the commands in [app-starts.mjs](../web-dev/app-starts.mjs) and [export-opens.mjs](../web-dev/export-opens.mjs).

The same run also starts an isolated loopback receiver with a disposable key. Only a Minecraft server and a receiver both bound to 127.0.0.1 can use the offline-mode HTTP fixture.

The test compares the five help forms for an ordinary player, an approved creator, a full operator and the console, checks Tab suggestions in both command menus and rejects level 3 administration. It temporarily promotes the builder and creator to test separate operator selections, player autocomplete, private clickable suggestions, demotion, changed copies and indirect commands. It checks that only the creator gets the confirmation code and that the receiver sees no publication until they agree.

The remaining checks cover denied publication, console inspection and grant, session and persistent consent, owner stop, share revision changes, link removal, a creator disconnect and progress with no players after restart. The test delays a create during a share change, rejects a reused consent command, confirms the saved chunk stays unloaded and verifies removal retries while paused and after a restart. It also checks damaged records can only trigger deletion.

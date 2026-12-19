# Follow a build after its creator leaves

This pilot requires a dedicated Litescape server and a separately provisioned publishing key. Existing file links work as before. A server can publish one placement at a time. Anyone with the link can view and copy the plan, even if the placement is private in Minecraft.

## Find the commands

On a dedicated server, type `/litescape`, `/litescape help` or `/litescape --help`. The same help is available as `/litescape live help` and `/litescape live --help`. Press Tab after `/litescape ` or `/litescape live ` to see available commands. In the server console, omit the leading slash.

Help shows examples for your role. An approved creator sees how to publish and stop. A full operator sees how to inspect, grant and revoke. Use `/litescape live` on its own for current status and your private actions.

## As the creator

1. Share a placement with the Minecraft server. Stay online while the operator checks the placement and grants access.
2. Run `/litescape live`. Check the placement, revision, dimensions and whether it will restart automatically. Choose a public title without personal details.
3. Click **Add public title** to fill in the command for this grant. Type your public title after the approval code, for example `River bridge` (1–80 characters). Check that the command says `publish` for this session or `publish-persistent` for automatic restarts. Press Enter only if you agree. An old approval code cannot publish a new revision.
4. Wait for **Copy public link** in chat. Click it to copy the link. Run `/litescape live` again to retrieve the link or check a delay. Leaving the game keeps the link running.
5. Run `/litescape live stop` to withdraw consent and end the grant. The server stops checking the world immediately and requests link removal. If the service is unreachable, a snapshot can stay public until removal succeeds. Ask the operator to confirm removal. A fresh grant and publication get a new link.

The public plan includes its dimensions, block states and a progress code at each planned position. A viewer can infer where work is happening. The publisher leaves out world coordinates, actual world blocks, names of players and files, signs' text, inventories, notes, entities and surroundings. A copied plan or screenshot can't be recalled.

## As the operator

### Set up the server once

Use an online-mode dedicated server. Keep the key in `config/litweb-live.key`, readable only by the server account. Never put it in chat, a URL, source control or a support log. Use the HTTPS origin supplied for your pilot, without a path or trailing slash. Add these two lines to `config/litweb-server.properties`.

```properties
live-publishing=true
live-origin=https://your-pilot.example
```

Restart the server. If the server pauses when empty, the link goes stale then too. On versions with `pause-when-empty-seconds`, setting that server property to `-1` keeps the server running when empty. Consider the cost of keeping it online. Litescape leaves that setting alone.

### Approve one build from Minecraft

Once the server is set up, there is no player allowlist to edit and no restart for a grant. Use a full operator account (level 4) directly in chat. Ordinary Minecraft sharing, invitations and lower operator levels do not give anyone public link permission.

1. Ask the creator to share their placement with the server and stay connected. Type `/litescape live inspect `, then press Tab to choose an online name, for example `/litescape live inspect RiverOwner`.
2. Check the private results. Match the player UUID, build name, dimension, coordinates, size and revision. Only approve a region you are comfortable exposing. A specially chosen plan can reveal whether blocks match there.
3. Click **Grant session** for the usual choice. The link ends on server restart. Choose **Allow restarts** only if you want automatic resumption. Check the filled command and press Enter. You can also type `/litescape live grant <share-id>` or `/litescape live grant-persistent <share-id>` using the ID on the same row. The extra number in a click suggestion ties it to that inspection. If you choose the wrong build, run `/litescape live revoke` immediately.
4. Wait for the creator to confirm with a public title. Only they receive the approval code. Permission by itself never publishes the build. If you own the build, you still need to confirm separately.
5. Check `/litescape live` for status. Use `/litescape live revoke` even if the creator is offline. The creator can also use `/litescape live stop`. Wait for **Public link removed** before removing or changing the origin or key.

Choose within two minutes. Inspect again after a failed choice, another inspection, a change to the placement, a reconnection or a change in operator privileges. Each operator and the console have separate selections. The server permits one active grant. To replace it, revoke it first and wait for removal.

**Dedicated server console.** Use the same commands without the leading slash. Copy the printed `litescape live grant <share-id>` or use `litescape live grant-persistent <share-id>`. The console also accepts `litescape live stop` as an alias for revoke. Command blocks, functions and commands redirected through `execute` cannot approve or publish.

### Recovery

Removal retries continue while an empty server is paused and after a restart. The service must permanently reject new writes to a deleted link, including any delayed request that outlived a network timeout.

Keep the files in `config/` separate from world restores. The server saves the public id and origin before sending anything. For persistent consent it also records the title, owner UUID, approved placement, revision, block hash, accepted substitutes, a fingerprint of the key and a world identity checked against the save. Never restore an old grant over a revocation. Leave those files in place while removal is pending. If the origin or key is missing, restore the original settings so removal can finish. A missing or damaged link record can be recovered from persistent consent for deletion only. If the records disagree, publication stays disabled. Preserve both files and contact the service operator if the records conflict or credentials are lost.

While the server is down the last snapshot stays readable. On startup a session publication is removed. A persistent publication keeps its URL only after validating the world, configuration, credential and exact share. Changing the shared copy or its accepted substitutes requires a new approval. After an interruption, check the server clock and `litescape live` before sharing a link again.

If a new link reports a conflict (409) followed by repeated missing-link errors (404), check whether the service's single publishing slot is occupied. Revoke the failed attempt and wait for confirmation. Ask the previous publisher to stop or contact the service operator if that publisher is gone. Once the slot is available, inspect the placement again, grant permission and have the creator approve a new link.

## What runs on the server

The server observes the approved box roughly every 30 seconds, whether it has zero viewers or a full audience. One plan may have up to 262,144 positions, 256 per side, 64 chunks, 4,096 vanilla states including air and a bounded encoded size. The server compares at most one 16 × 16 × 16 section per tick and has at most one saved chunk read outstanding for the scan.

Loaded blocks take precedence. For an unloaded chunk the server can read saved block states from an already complete chunk in this Minecraft version. This never adds a ticket, generates terrain, runs farms or simulates an absent player. Missing, incomplete or unreadable data counts as unknown. On older releases, Minecraft’s storage reader can create an empty region file when a region is missing. An unknown observation or 90 seconds without a fresh observation marks the public snapshot stale. Spectators connect only to the hosted service. Ordinary region, selection and progress requests still use loaded chunks only.

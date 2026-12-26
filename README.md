# Futtobe

## Gameplay

Fight on a floating island in a 3D free-for-all. Each fighter starts with **100 HP**. The last fighter with HP remaining wins. If the last fighters go down together, the match ends in a draw.

**Single Player** — Choose 2, 4, 6, 8, 12, or 16 fighters, including yourself. Bots fill the remaining slots. The arena grows with the starting roster, from 33 to 51 meters across. After elimination, you can spectate or select **Play again**.

**Multiplayer** — Choose a room capacity of 2, 4, 6, or 8 and select **Create room**. Share the invite link or 16-character code with friends. Guests select **Join room**. Wait for everyone you invited to connect before selecting **Ready**. The match starts as soon as all connected players are ready, even if the room has empty slots. At least two players are required.

| Control | Action |
| --- | --- |
| WASD or arrow keys | Move. The arrow keys also set your facing direction. |
| Space | Swing at a nearby opponent. Hold to repeat. |
| Left mouse button | Swing toward the cursor. A gold ring marks the assisted target. |
| Z or right mouse button | Send a ring wave in every direction. |
| X | Fire a straight wave that passes through opponents. |
| C | Guard while moving at full speed. Release to attack. |
| Esc | Pause solo play or open the multiplayer exit menu. |
| F3 | Toggle performance and connection statistics. |

Swings and ring waves deal **2 HP** per hit. Straight waves deal **3 HP**. Hold either wave control to fire immediately and repeat every 0.6 seconds. Both waves travel to the edge of the arena. Enemy waves appear in red.

Guard just before impact to block all attack damage for 0.2 seconds. Keep holding to prevent knockback and take only 1 HP per hit. Falling costs 10 HP. Survive the fall and you return after 1.4 seconds. After three minutes, every surviving fighter loses 5 HP per second. Guarding cannot prevent fall or overtime damage.

## Architecture diagram

```mermaid
flowchart TB
    subgraph Cloudflare
        Assets["Static assets · public/"]
        Worker["Worker · /api/room/*"]
        Room["Room Durable Object · one per room code"]
        Worker -->|Route WebSocket upgrade| Room
    end

    subgraph Browsers
        Solo["Single player · local simulation and bots"]
        A["Player A · local simulation"]
        B["Player B · local simulation"]
        C["Player C · local simulation"]
        A <-->|WebRTC| B
        B <-->|WebRTC| C
        C <-->|WebRTC| A
    end

    Assets --> Solo
    Assets --> A
    Assets --> B
    Assets --> C
    A <-->|Lobby signaling| Room
    B <-->|Lobby signaling| Room
    C <-->|Lobby signaling| Room
```

The diagram shows a three-player room. Every pair of players opens a direct WebRTC data channel. Once all players confirm the roster, seed, and initial state, the room starts the match and closes the signaling sockets. Each browser runs the same simulation at 30 ticks per second, exchanges inputs with every peer, and compares state checksums. Three.js renders the arena locally.

## Deployment

Use Node.js 22.19.0 or later. Run commands from the project root.

**Local solo play** — Double-click `Play-Futtobe.cmd` on Windows or run `npm run solo` and open the URL printed in the terminal. Keep the terminal open while playing. The launcher serves the bundled game files and requires no package installation.

**Cloudflare Workers** — Install the pinned dependencies, sign in, and preview the deployment.

```sh
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler deploy --dry-run
```

Verify the account and the Worker name in [wrangler.jsonc](wrangler.jsonc). The configuration serves `public/`, routes room requests to `worker/index.js`, and binds the SQLite-backed `Room` Durable Object as `ROOMS`. Keep credentials and private files outside `public/`.

When ready to publish, run the following command and open the HTTPS URL printed by Wrangler.

```sh
npx wrangler deploy
```

## Limitations

- Use a desktop browser with WebGL 2, a keyboard, and a mouse. Opening `public/index.html` directly only displays launch instructions. The solo launcher does not host multiplayer rooms.
- Direct WebRTC connections use STUN without a TURN relay. Some routers and firewalls can prevent a room from connecting. Peers may see one another’s network addresses. Share invitations only with people you trust.
- Switching tabs pauses solo play. In multiplayer, the match continues and your fighter stops taking input until you return. Your fighter can still take damage. If a browser suspends a tab, a peer disconnects, or the game loses synchronization, the match can time out or end for everyone. Players cannot reconnect or join mid-match.
- Each player runs the simulation. Checksum comparisons detect disagreements but cannot guarantee fair play. An eight-player room requires 28 direct connections. Public eight-player matches have yet to be verified.
- Cloudflare usage limits can prevent new rooms from opening. Solo games and matches that have completed signaling can continue without the room service.
- Solo wins and settings are stored in the current browser for the site's origin. Changing the browser, host, or port gives you a separate record.

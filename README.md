# Futtobe

Play online at [https://futtobe.twdev.xyz/](https://futtobe.twdev.xyz/).

## Gameplay

Fight on a floating island in a 3D free-for-all. Each fighter starts with **100 HP**. The last fighter with HP remaining wins. If the last fighters go down together, the match ends in a draw.

![Eight fighters battle on a floating island as ring waves spread across the arena](media/gameplay.jpg)

The main menu shows **Online** and **Total players**. Online counts browsers seen in the past 60 seconds, including those in the menu, lobby, and matches. Total players counts each browser once when it first starts a solo or multiplayer match. Bots and replays do not increase the total.

**Single Player** — Choose 2, 4, 6, 8, 12, or 16 fighters, including yourself. Bots fill the remaining slots. The arena grows with the starting roster, from 33 to 51 meters across. After elimination, you can spectate or select **Play again**.

**Multiplayer** — Choose a room capacity of 2, 4, 6, or 8 and select **Create room**. Share the invite link or 16-character code with friends. Guests select **Join room**. Wait for everyone you invited to connect before selecting **Ready**. The match starts as soon as all connected players are ready, even if the room has empty slots. At least two players are required.

The lobby stays open for remaining players when someone leaves, including the host. An interrupted countdown or startup returns players to the same room. Once a match is underway, two or more remaining players can continue from a shared game state after a brief pause. When only one player remains in the room, a 60-second countdown starts. The room closes unless another player joins and selects **Ready** before the deadline.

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

Touch screens show movement arrows and buttons for Swing, Ring, Line, and Guard. Hold a direction and an action together to move while fighting.

Swings and ring waves deal **2 HP** per hit. Straight waves deal **3 HP**. Hold either wave control to fire immediately and repeat every 0.6 seconds. Both waves travel to the edge of the arena. Enemy waves appear in red.

Guard just before impact to block all attack damage for 0.2 seconds. Keep holding to prevent knockback and take only 1 HP per hit. Falling costs 10 HP. Survive the fall and you return after 1.4 seconds. After three minutes, every surviving fighter loses 5 HP per second. Guarding cannot prevent fall or overtime damage.

## Architecture diagram

```mermaid
sequenceDiagram
    participant A as Browser A
    box Cloudflare
        participant S as Static Assets
        participant W as Worker
        participant R as Room Durable Object
        participant T as STUN
    end
    participant B as Browser B

    A->>S: Load game over HTTPS
    B->>S: Load game over HTTPS
    Note over S: Serve HTML, JavaScript and assets from public/

    Note over W: Check each request before forwarding<br/>Per IP, create 10/min or join 40/min. Over limit returns 429.
    A->>W: Request a WebSocket to create a room
    W->>R: Forward accepted upgrade by room code
    B->>W: Request a WebSocket with the invite code
    W->>R: Forward accepted upgrade to the same room
    Note over R: One Durable Object per room handles lobby and signaling

    A->>T: Ask for public address and port
    T-->>A: Report observed address and port
    B->>T: Ask for public address and port
    T-->>B: Report observed address and port
    A->>R: Send SDP offer and ICE candidates
    R-->>B: Forward offer and candidates
    B->>R: Send SDP answer and ICE candidates
    R-->>A: Forward answer and candidates
    Note over A,B: ICE connectivity checks establish a direct WebRTC data channel

    A->>R: Ready
    B->>R: Ready
    Note over A,B: Room sends the roster and match seed
    A->>B: Verify initial match state over WebRTC
    B->>A: Verify initial match state over WebRTC
    A->>R: Confirm
    B->>R: Confirm
    Note over A,B: Room starts a short countdown and checks that all peers are still ready
    Note over A,B: Room sends Go and keeps the room connection open
    loop Match and result verification
        A->>B: Game inputs and state checksums
        B->>A: Game inputs and state checksums
    end
    Note over R: On departure, coordinate the shared resume tick
```

Static file requests go straight to Static Assets. Requests to `/api/room/*` go to the Worker first. STUN helps the browsers discover connection candidates, and gameplay traffic stays on the peer data channels. In larger rooms, every pair opens its own channel and each browser runs the simulation locally. [Static Assets](https://developers.cloudflare.com/workers/static-assets/binding/) · [Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

Visible tabs check in with `POST /api/players` every 20 seconds and report their first match. The Worker limits these requests to 120 per IP per minute. A separate `PlayerStats` Durable Object uses a random ID stored in IndexedDB to count each browser profile once across tabs.

## Deployment

Use Node.js 22.19.0 or later. Run commands from the project root.

**Local solo play** — Run `npm run solo` and open the URL printed in the terminal. Keep the terminal open while playing. The local server uses the bundled game files and requires no package installation.

**Cloudflare Workers** — Install the pinned dependencies, sign in, and preview the deployment.

```sh
npm ci
npx wrangler login
npx wrangler whoami
npx wrangler deploy --dry-run
```

Verify the account and the Worker name in [wrangler.jsonc](wrangler.jsonc). The configuration serves `public/` and routes `/api/*` to `worker/index.js`. Keep both migrations. They provision the SQLite-backed `Room` (`ROOMS`) and `PlayerStats` (`PLAYER_STATS`) Durable Objects. Keep credentials and private files outside `public/`.

When ready to publish, run the following command and open the HTTPS URL printed by Wrangler.

```sh
npx wrangler deploy
```

## Limitations

- Use a browser with WebGL 2. Play with a keyboard and mouse or the on-screen touch controls. Opening `public/index.html` directly only displays launch instructions. The local solo server does not host multiplayer rooms.
- Direct WebRTC connections use STUN without a TURN relay. Some routers and firewalls can prevent a room from connecting. Peers may see one another’s network addresses. Share invitations only with people you trust.
- Switching tabs pauses solo play. In multiplayer, your fighter stops taking input and can still take damage. A departure can briefly pause the match while the remaining browsers agree on a common tick. A network failure or mismatch that prevents resynchronization can end the round. Players cannot reconnect or join mid-match.
- Each player runs the simulation. Checksum comparisons detect disagreements but cannot guarantee fair play. An eight-player room requires 28 direct connections. Public eight-player matches have yet to be verified.
- Cloudflare usage limits can prevent room access. Solo games run locally.
- Solo wins and settings are stored in the current browser for the site's origin. Changing the browser, host, or port gives you a separate record.
- Player counts are estimates based on browser reports since the stats feature was deployed. Switching devices or profiles, clearing site data, or blocking storage can count the same person again. The counters stay hidden on the local solo server or when the stats service is unavailable.

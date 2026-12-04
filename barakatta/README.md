# Barakatta

A 7x7 board game played with seven two-coloured coins instead of dice. Bring your stones out, dodge the knock-outs, reach W first.

## Run it
```
npm install
node server.js          # http://localhost:3000
```
Pass-and-play on one device also works by opening `index.html` directly. Online rooms need `server.js`.

## Play online with friends
Start the server, then put a tunnel in front of it. Everyone opens the same link, picks Individual or Team, and one person creates a room while the others type the 5 letter code.

- ngrok: `ngrok http 3000` and share the https link it prints.
- Cloudflare: `cloudflared tunnel --url http://localhost:3000` and share the trycloudflare.com link.
- Deploy: `render.yaml` (Render) and `Dockerfile` (Fly.io, Railway, any Docker host) are included. The server uses the `PORT` variable and has a `/healthz` check. It needs WebSocket support, which these hosts have.

Rooms live in the server's memory and the host's browser runs the game, so the host must keep the page open.

## Rules
- Coins: 7 coins, each white or black (fair 50/50, `sfc32` PRNG seeded from `crypto.getRandomValues`). 0 white = 12, 1 white = 11, 2 to 7 white = 2 to 7.
- Stones per home: 4 to 8 (host chooses in the lobby).
- Entering stones (needs 5, 6 or 11): 5 brings out 5 stones, 6 brings out 6, 11 brings out all waiting stones (fewer if fewer wait). 7 and 12 never bring stones out; they only move.
- If you have no stone in play, an entering number brings the stones out by itself. If you do have a stone in play, the number waits in your numbers box and you choose: bring stones out, or move a stone.
- Roll again after 5, 6, 7, 11 or 12. Rolling ends on 2, 3 or 4.
- Nothing moves automatically. Every number goes into the Numbers box. After rolling ends, tap a number, then tap the stone to move (or "Bring out"). Numbers can be used in any order. Numbers that cannot do anything are dropped.
- Each player (also each team member) must roll a 5, 6 or 11 once before their numbers count.
- Knock-outs, safe squares and winning work as before.

## Files
- `index.html`   the finished game (single file, built)
- `server.js`    web server and room relay (WebSocket, `ws` package)
- `src/page.html` interface, `src/logic.js` rules engine, `src/net.js` browser side of online rooms
- `build.py`     joins the three source files into index.html (`python3 build.py`)
- `tests/test.js` PRNG statistics and rule tests (`node tests/test.js`)

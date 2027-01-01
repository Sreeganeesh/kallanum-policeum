# കള്ളനും പോലീസും | Kallanum Policeum

Two online 3D party games in one link. No app, no login, English and Malayalam, with voice chat. The host picks the game in the room.

- **Kallanum Policeum**: the paper-slip game, 3 to 15 players.
- **Haunted Tharavadu**: escape the Yakshi together, 1 to 15 players.

## Run it on your computer

Needs [Node.js](https://nodejs.org) 20 or newer.

```
npm install
npm start
```

Open http://localhost:3000. The terminal also prints an address for phones on the same Wi-Fi. Open that address on the computer too before you share the QR code, because the QR code points to whatever address you are using.

## Put it online free with Render

1. Create a GitHub repository and push this folder to it.
2. On https://render.com choose **New > Blueprint** and pick the repository. `render.yaml` has all the settings.
3. Share the address Render gives you.

Free servers sleep when nobody is playing, so the first visit afterwards is slow. Rooms live in memory: a restart or a new deploy ends games in progress. Run a single instance, because rooms are not shared between servers.

## Voice chat

Players tap the microphone button to join, and tap it again to mute. Audio goes directly between players' browsers and is not recorded.

- The microphone only works on an `https://` link (Render gives you one) or on `localhost`. It does not work on the plain `http://` Wi-Fi address.
- Some networks, often mobile data, block direct connections. To cover those, add a TURN relay:
  1. Create a free account with a TURN provider, for example https://www.metered.ca/tools/openrelay/, and copy its ICE servers list.
  2. In Render, open your service, then **Environment**, and add a variable named `ICE_SERVERS` holding that list as JSON:

```
[{"urls":"stun:stun.l.google.com:19302"},{"urls":["turn:YOUR_TURN_HOST:443?transport=tcp"],"username":"YOUR_USERNAME","credential":"YOUR_PASSWORD"}]
```

  Players' browsers receive these details, so use ones made only for this game.
- Everyone sends audio to everyone else, so very large rooms use more data and battery.

## Files

| File | What it does |
| --- | --- |
| `shared/engine.js` | All rules, points, timers and bots. Change `ROLES` or `DEFAULT_SETTINGS` here |
| `shared/haunt.js` | Haunted Tharavadu rules: the house, the Yakshi, lamps, timings, difficulty |
| `public/haunt.js` | Haunted Tharavadu 3D view and controls |
| `server.js` | Web server, room codes, QR codes, reconnecting |
| `public/main.js` | Screens and buttons |
| `public/scene.js` | The 3D table, characters and effects |
| `public/voice.js` | Voice chat |
| `public/audio.js` | Music and sound effects, generated in code |
| `public/i18n.js` | Every English and Malayalam sentence |
| `test/` | Rule tests: `npm test` |

`npm run build:solo` makes a single HTML file for playing against bots without a server.

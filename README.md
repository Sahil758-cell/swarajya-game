# Swarajya: Mavala te Sarsenapati

A 3D open-world Maratha history game that runs in the browser (PC and mobile).
Play as Raghoji and rise from Mavala to Sarsenapati across 7 story missions (1646 to 1674).

Built with three.js (loaded from the jsDelivr CDN). No build step needed.

## Run on GitHub Pages
1. Upload `index.html` and the `js` folder to the root of a public repo.
2. Settings → Pages → Source: Deploy from a branch → `main` / root → Save.
3. Open `https://<your-username>.github.io/<repo-name>/`.

## Run locally
The game uses JavaScript modules, so it needs a small web server (opening index.html directly won't work):

    python -m http.server 8080

Then open http://localhost:8080

## Controls
- PC: WASD move, mouse look, Shift run, C crouch, Space jump, F roll, click strike, right-click/Q shield (parry), R sling, E use, G squad, H horse, M map, Esc pause, N sound
- Mobile: left thumb joystick, drag right side to look, on-screen buttons. Play in landscape.

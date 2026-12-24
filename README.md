# Reel Studio

A local web app, for one person, that plans, makes and exports Instagram reels, carousels and posts. It runs on your own computer at `http://127.0.0.1:4173`; nothing is hosted.

- **Plan:** three ideas a day for each page, then a script to check, then the finished post, with the best time to post it.
- **Paper-cut reels:** your own cutout in real places, with objects that land on the spoken word.
- **Presenter reels, carousels, photo posts and filmed reels.**
- **Voices:** Kokoro, or a clone of your own voice made on your computer.
- **AI:** Claude plans, through the `claude` app you are signed in to. Gemini builds, with your own free key. Ollama is the offline fallback.

## Start
You need Windows, [Node 22+](https://nodejs.org), [FFmpeg](https://ffmpeg.org) and Python 3.12 (`pip install faster-whisper opencv-python scenedetect pillow numpy`).

```
npm install
npm start
```

Then open `http://127.0.0.1:4173`. On Windows you can double-click `start.bat` instead; it first stops whatever is using port 4173. `npm test` runs the tests.

## Set it up as yours
- **Gemini, Pexels and Pixabay keys:** paste them in Settings. They are saved in `storage/config.json`, which git ignores. Never commit that file.
- **Your pages:** two example pages are added on the first start. Change or delete them.
- **Your goal:** `lib/goal.mjs`.
- **The host is called Alex.** Replace "Alex" and "alex" in the code with your name if you want.
- **Your cutout:** face pictures go in `storage/styles/paper-cut-story/assets/mini-me/` (`smile.png`, `grin.png`, `open.png`, `left.png`, `right.png` and so on), clothes in its `clothes` folder. Without them, choose a reel without a host.
- **3D characters:** the AI video style needs your own pictures in `storage/styles/gemini-pack-3d/assets/`. None are included.
- **Sound effects:** put your own in `sfx/`. A missing one is left out.

## Posting by itself
Off unless you tick it on a post. It uses the Antigravity app's browser, where you sign in yourself; the app never sees your password. Instagram may limit accounts it thinks are automated, so use it at your own risk.

## Safety
The app listens on `127.0.0.1` only and has no login. Don't open it to a network.

## Credits
Pictures and sounds: `lib/real-art/SOURCES.md` and `lib/ride-art/README.md`. Some need a credit in your caption; the app adds it. Fonts: Montserrat, Manrope and Newsreader (SIL Open Font License). 3D: three.js (MIT).

## Licence
The code is under the MIT License (see `LICENSE`). The pictures, sounds, fonts and three.js keep their own licences, listed under Credits.

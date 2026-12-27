<img src="assets/icon.svg" width="64" height="64" alt="">

# Hell House

Your sister disappeared when you were nine. Last night, she telephoned.

Hell House is a first-person horror game that runs in your browser. It's free, it's written in [Blood](https://blood-lang.org/), and it's drawn with WebGPU.

**[Play it](https://nearbycoder.github.io/hell-house/play/)** or [see the site](https://nearbycoder.github.io/hell-house/).

![A dark corridor lit by a torch, with a tall pale figure standing in it](docs/site/walk/48.webp)

It contains sudden loud noises, flashing light, being chased, a child in danger, and death. In the settings you can reduce the flashing, and you can stop it from catching you.

## Playing

You need a browser with WebGPU: a current Chrome or Edge, Safari 26 or later, or a recent Firefox. Wear headphones.

| | |
|---|---|
| Look | Mouse |
| Walk | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> |
| Run | <kbd>Shift</kbd> (it can hear you) |
| Crouch | <kbd>C</kbd> |
| Touch, open, hide, answer | <kbd>E</kbd> |
| Torch | <kbd>F</kbd> |
| Pause | <kbd>Esc</kbd> |

Gamepads and touch screens work too. There are two endings.

The game times your graphics card before the door opens and picks how much detail to draw, then keeps adjusting as you play. To choose for yourself, use *detail* in the settings.

## Building

You need [Blood](https://blood-lang.org/) 0.0.24, and LLD (`brew install lld@22 llvm@22` on a Mac). `package.blood` pins the version: if you have another one, run `blood toolchain install 0.0.24 --no-default`, and `./build.sh` will use it. It refuses to build with anything else.

```sh
./build.sh                      # src/*.blood -> docs/play/hellhouse.wasm
blood test                      # includes two bots that play the whole story, one to each ending
node tools/flicker.mjs          # finds surfaces in the finished house that would flicker against each other
node tools/pace.mjs             # tries the frame-rate keeper on pretend machines, fast and slow
node tools/bench.mjs            # times each part of a frame around the house; --shots takes pictures to compare
python3 -m http.server -d docs  # then open http://localhost:8000/
```

The built game is checked in, so you can serve `docs/` without building anything.

## How it's put together

Blood decides everything, and the page only shows it. The WebAssembly module imports nothing at all.

| | |
|---|---|
| `src/house.blood` | The house itself: walls, doorways, stairs, panelling, cornices and picture frames |
| `src/pieces.blood` | The furniture, piece by piece |
| `src/furnish.blood` | What stands and hangs where, room by room |
| `src/body.blood` | The thing in it: a signed-distance sculpture, meshed at load and bent by sixteen bones |
| `src/hush.blood` | How it hears, sees, searches and hunts |
| `src/story.blood` | The script, beat by beat, and the small wrongnesses in between |
| `src/game.blood` | Moving, touching, doors, weather, and the sound mix |
| `src/frame.blood`, `src/api.blood` | What the page needs for each frame, and the exported functions |
| `src/bot.blood` | The bots |
| `docs/play/gpu.js`, `docs/play/shaders/` | WebGPU: torch, candle and lightning shadows, light in the air, a working mirror, and film |
| `docs/play/pace.js` | Keeps it smooth by choosing how finely to draw |
| `docs/play/audio.js` | Web Audio: sounds placed around you, and muffled by the walls between |
| `tools/` | The scripts that made the voices, sounds and pictures, and the one that photographs the game |

## Credits and licences

The code is under the [MIT licence](LICENSE).

The voices, sound effects, paintings and surface textures were generated with AI models, run locally. No real person's face or voice was used.

- **Voices**: invented from written descriptions with [Qwen3-TTS](https://huggingface.co/Qwen) (Apache 2.0), then cloned and performed with [NeuTTS Mini 1](https://huggingface.co/neuphonic/neutts-mini-1), under the NeuTTS Open License 1.1. That licence limits commercial use, so read it before you sell anything made with these recordings.
- **Sound effects**: [MOSS-SoundEffect](https://huggingface.co/OpenMOSS-Team) v2 (Apache 2.0). A few, such as the music box, are synthesised in `tools/audio/sfx_master.py`.
- **Paintings and textures**: FLUX.3 klein by Black Forest Labs, under the FLUX Kommunity License.
- **Type**: [IM Fell English](https://fonts.google.com/specimen/IM+Fell+English) by Igino Marini (SIL Open Font License) and [Special Elite](https://fonts.google.com/specimen/Special+Elite) by Astigmatic (Apache 2.0). Their licences are in `docs/fonts/`.

Created in [T3 Code](https://t3.codes).

# The public app

A download for people who have never opened a terminal. It runs on their own computer: no server, no account, no running cost for anyone.

| | |
|---|---|
| Build | `npm run release` (all) or `npm run release -- linux-x64`; archives and their SHA-256 in `outputs/release/` |
| Inside | our code, the libraries for that system, Node.js, demo pictures, licence texts |
| Start file | `Start Studio.cmd`, `Start Studio.command`, `start-studio.sh` → `desktop/start.mjs`: makes the person's folder, finds a free port, opens the browser; a second start opens the running app |
| Person's files | `AI Commercial Studio` in their home folder. Replacing the program folder never touches it |
| Free tools | fetched after pressing a button (`engine/setup.mjs`), kept in `~/.cache/ai-commercial-studio/tools` and `~/.cache/hyperframes`, shared by later versions |
| Limits | none: no video count, no mark, no plan (`DESKTOP` in `engine/plans.mjs`). Credits and plans stay hidden while payments are locked |

## First start

1. Video tool: FFmpeg and FFprobe, about 60 MB. Not in our download, because the builds with H.264 are GPL.
2. Drawing engine: Chrome Headless Shell, about 115 MB, through HyperFrames.
3. Optional: speaking voices (about 460 MB with a private Python that no other program sees), expressive voices (about 1 GB), and the listening tool that hears words in your own clips (about 260 MB), with a sharper model for fewer mistakes (about 485 MB more), and the background tool that finds the person in a clip (26 MB, or about 140 MB when neither voices nor the listening tool are there).

FFmpeg, uv and the voice models have a fixed version, size and SHA-256; Python packages install only with matching hashes. Chrome is fetched over HTTPS by HyperFrames in the version it names, without a fingerprint of ours. An interrupted download of a file goes on where it stopped.

## Privacy

The app sends no statistics. HyperFrames' and ONNX Runtime's reporting is switched off. Checked on Linux by recording every connection while a film with a voice was made: none left the computer.

## Checked and not checked

- Linux: the finished archive was unpacked and started with an empty home folder and without FFmpeg, Python or Node; set-up, a preview and a final video with a voice worked and passed every quality check.
- Windows and Mac: the archives are built, and the libraries and voice packages for them resolve and download. **They have never been started on a real Windows or Mac.** Do that before publishing.
- The app is not signed. Windows and macOS show a warning at the first start; `Read me first.txt` explains it. Removing it costs money (an Apple developer membership, a Windows certificate).
- The FFmpeg build offered for Macs with an Apple chip calls itself `nonfree` as well as GPL. We do not pass it on, but a cleaner source would be better.
- No automatic updates: people download the new version. Films, uploads and settings live in "AI Commercial Studio" in the home folder, so the new version finds them (tried from 0.1.0 to 0.2.0 on Linux). While an older copy is open, the new one says so and stops.

## Before publishing (the owner decides)

Name, licence and price of the app, where it is offered, a privacy statement and terms read by a lawyer, a contact address.

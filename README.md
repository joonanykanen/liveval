<p align="center">
  <img src="assets/logo-banner.png" alt="liveval" width="480">
</p>

<p align="center">
Live chess analysis for Lichess games and broadcasts. Paste a Lichess link and a local Stockfish engine evaluates the position with MultiPV lines, a Syzygy or Lichess tablebase overlay, and an eval bar.
</p>

## Requirements

- Node.js 20 or newer and pnpm
- Stockfish 19 (or newer) as a UCI binary

### Install Stockfish

Build from source for the deepest search per second:

```sh
git clone --depth 1 https://github.com/official-stockfish/Stockfish
cd Stockfish && make -C src net && make -C src profile-build ARCH=native -j8
```

Set the engine path in Settings to `Stockfish/src/stockfish`.

Windows and Linux: download a binary from https://stockfishchess.org/download/, then set its path in the app under Settings. The default path is `stockfish`, resolved from your PATH. The packaged macOS app also probes `/opt/homebrew/bin` and `/usr/local/bin` when the default stays unresolved.

The engine path, threads, hash size, MultiPV count, and Syzygy path live in the app config file under your user data directory.

## Setup

```sh
pnpm install
pnpm dev
```

`pnpm build` produces the distributable bundles in `out/`.

## Tablebases

Two sources, both optional:

- **Local Syzygy**: download the 5-man tablebase set from https://syzygy-tables.info/ and set the folder path in Settings. Stockfish then plays endgames with tablebase accuracy. The 6-man set is large and not required.
- **Lichess tablebase API**: the app queries https://tablebase.lichess.ovh for the current position and shows a WDL badge on the last move. This needs no setup.

## Usage

- Paste a game link (`https://lichess.org/<id>`), an export link, or a broadcast link (`https://lichess.org/broadcast/<tour>/<stage>/<round>`). Broadcast links follow the round and list every game in it; picking a game switches the analysis.
- Live games update as moves arrive. Finished games load through the PGN export endpoint.
- Arrow keys step through the game. End jumps to the last position.
- The eval bar shows the Stockfish score. Analysis lines list MultiPV candidates with depth, score, and SAN.
- Non-standard variants show a notice and skip analysis.

## Tech

- [Electron](https://www.electronjs.org) + [Vite](https://vite.dev) + [React](https://react.dev), state via [mobx](https://mobx.js.org)
- [chessground](https://github.com/lichess-org/chessground) renders the board; [chess.js](https://github.com/jhlywa/chess.js) handles move legality and SAN
- [Stockfish](https://github.com/official-stockfish/Stockfish) runs the analysis

## Development

```sh
pnpm test        # node --test over tests/
pnpm typecheck   # tsc for main and renderer configs
```

## Screenshot

<img src="assets/screenshot.png" alt="liveval analyzing a live broadcast game" width="800">

Here in this position `h4` is the _only move_ that holds according to the computer. This is highlighted by the only green arrow.
# Arcade-Engine (Vendored Runtime Snapshot)

Do not edit files in `vendor/arcade-engine/` directly.
Author, refine, and register scenes in `Arcade-Engine`, then sync this snapshot:

```sh
node tools/update-arcade-engine.mjs
```

## Provenance

- Upstream: `https://github.com/nowimhere3/Arcade-Engine`
- Ref: `main`
- Commit: `2ae08ac936738d8c8206fec957a13a3c6827f377`
- Engine API version: `v1`
- Scenes (29): starfighter, projector, science-lab, tape-machine, deep-sea-diver, superspy, aquarium, drive, control-room, pinball-panic, mission-control, the-hacker, under-the-bodhi-tree, dragons-lair, pirates-cove, samurai, starfighter-2, deep-sea-diver-2, starfighter-3, samurai-2, pirate-2, samurai-3, pirate-3, record-player, the-gunslinger, the-fisherman, ufo-abduction, ufo-abduction-2, sasquatch

## Pin / Rollback / Verify

- Pin or roll back to a specific upstream ref/SHA:
  `node tools/update-arcade-engine.mjs --ref <tag-or-sha>`
- Verify local snapshot integrity against `UPSTREAM.json`:
  `node tools/update-arcade-engine.mjs --check`

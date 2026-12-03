# Arcade-Engine (Vendored Runtime Snapshot)

Do not edit files in `vendor/arcade-engine/` directly.
Author, refine, and register scenes in `Arcade-Engine`, then sync this snapshot:

```sh
node tools/update-arcade-engine.mjs
```

## Provenance

- Upstream: `https://github.com/nowimhere3/Arcade-Engine`
- Ref: `main`
- Commit: `1df280ecb34400d5f361651f82e7b569b84cdd5d`
- Engine API version: `v1`
- Scenes (16): starfighter, projector, science-lab, tape-machine, deep-sea-diver, superspy, aquarium, drive, control-room, pinball-panic, mission-control, the-hacker, under-the-bodhi-tree, dragons-lair, pirates-cove, samurai

## Pin / Rollback / Verify

- Pin or roll back to a specific upstream ref/SHA:
  `node tools/update-arcade-engine.mjs --ref <tag-or-sha>`
- Verify local snapshot integrity against `UPSTREAM.json`:
  `node tools/update-arcade-engine.mjs --check`

# Voxento Multiplayer Backend

Authoritative Colyseus server powering the Voxento multiplayer prototype. It tracks player state, applies stamina costs, and validates heals for the Phaser + React frontend in `../game_frontend`.

## Feature Highlights

- `MyRoom` maintains a map of players with positions, animations, tint, and a 1,000 HP economy.
- Schema-backed `Player` model (`uint16` health fields) prevents overflow with large health pools.
- Movement cost handler subtracts 2 HP per tick via `applyMoveCost`, never letting health dip below zero.
- Healing endpoint clamps incoming rewards using `HEAL_LIMIT = 200`, matching 10%/15% coin and quiz payouts.

## Requirements

- [Node.js 20+](https://nodejs.org/)
- npm (ships with Node)

## Install & Run

```bash
cd game_backend
npm install
npm run dev
```

The dev script launches a Colyseus server on `ws://localhost:2567`. Update the listen host/port inside `src/index.ts` if you need different bindings.

## Project Structure

```text
src/
    index.ts          # Server bootstrap, registers rooms
    app.config.ts     # Colyseus configuration (transport, monitor, etc.)
    rooms/game.room.ts# Core room logic: movement, heals, lifecycle
    schema/
        player.schema.ts# Player schema definition (health, tint, etc.)
        state.schema.ts # Root MyRoomState map of players
loadtest/
    example.ts        # Scriptable load-test client
ecosystem.config.cjs# PM2 process definition for production
```

## Gameplay Rules (Server-Side)

- **Join**: New players spawn near the platform, get a random tint, and start at full health (`setHealth(maxHealth)`).
- **Movement Cost**: `applyMoveCost` clamps requests to `MOVE_COST = 2`, ensuring serverside stamina usage matches the client.
- **Healing**: `applyHeal` floors the requested amount, caps by `HEAL_LIMIT`, and applies `setHealth` without exceeding `maxHealth`.
- **Leave**: Entities are removed from `state.players` and disappear on connected clients.

## Health & Sync Notes

- Keep backend health logic in sync with frontend expectations (currently 1,000 HP base, UI shows `0%–1000%`).
- When adjusting stamina costs or heals, update both `game.room.ts` and the frontend `LocalHealthController`.

## Deployment

- Use `npm run build` (or direct `tsc`) to compile to JavaScript before deploying.
- Consider PM2 or another process manager using `ecosystem.config.cjs` for uptime management.
- Secure via HTTPS/WSS and configure environment variables for production endpoints.

## Testing & Load

- Run `npm run loadtest` to execute `loadtest/example.ts` with `@colyseus/loadtest`, simulating clients for stress testing.

## Credits

Originally scaffolded from `create-colyseus-app` and adapted for the Voxento prototype. Thanks to the Colyseus community for the networking stack.
# voxento-game-demo-back

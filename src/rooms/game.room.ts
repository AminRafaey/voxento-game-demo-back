import { Room, Client } from "colyseus";
import { MyRoomState } from "../schema/state.schema";
import { Player } from "../schema/player.schema";
import { Coin } from "../schema/coin.schema";

export class MyRoom extends Room<MyRoomState> {
  state = new MyRoomState();
  private readonly tintPalette: number[] = [
    0xff6b6b, 0xffd93d, 0x6bc1ff, 0x9c6bff, 0x6bff95, 0xff9ff3,
  ];
  private readonly MOVE_COST = 2;
  private readonly HEAL_LIMIT = 200;
  private readonly GAME_DURATION_SECONDS = 60;
  private readonly SPAWN_BASE_X = 120;
  private readonly SPAWN_SPACING = 80;
  private readonly SPAWN_Y = 300;
  private readonly MAX_PLAYERS = 20;
  private readonly MIN_PLAYERS_TO_START = 1;
  private readonly MAP_WIDTH_TILES = 104; // Actual tilemap width from long_map.json
  private readonly TILE_WIDTH = 32;
  private readonly TILE_HEIGHT = 32;
  private readonly GROUND_Y_POSITIONS = [
    300, 332, 364, 396, 428, 460, 492, 524, 556, 588,
  ]; // Common ground heights

  private countdownInterval?: NodeJS.Timeout;
  private finishOrder: string[] = [];
  private usedTints = new Set<number>();
  private coinIdCounter = 0;

  onCreate(options: any) {
    console.log("MyRoom created! Room ID:", this.roomId);

    this.state.gameStarted = false;
    this.state.gameEnded = false;
    this.state.countdown = 0;
    this.state.adminId = "";

    // Set max clients
    this.maxClients = this.MAX_PLAYERS;

    // Handle player input with message type 0
    this.onMessage(0, (client, payload) => {
      this.handlePlayerMovement(client, payload);
    });

    this.onMessage("move-cost", (client, payload: { amount?: number }) => {
      this.applyMoveCost(client, payload);
    });

    this.onMessage("heal", (client, payload: { amount?: number }) => {
      this.applyHeal(client, payload);
    });

    this.onMessage("start-game", (client) => {
      this.handleStartGame(client);
    });

    this.onMessage("player-finished", (client) => {
      this.handlePlayerFinished(client);
    });

    this.onMessage("collect-coin", (client, payload: { coinId: string }) => {
      this.handleCoinCollection(client, payload);
    });

    // Generate coins for the game
    this.generateCoins();
  }

  onJoin(client: Client) {
    console.log(
      client.sessionId,
      "joined! Total players:",
      this.state.players.size + 1
    );

    // Calculate spawn position before creating player
    const spawnIndex = this.state.players.size;
    const spawnX = this.SPAWN_BASE_X + spawnIndex * this.SPAWN_SPACING;
    const spawnY = this.SPAWN_Y;

    // Create player with correct initial position
    const player = new Player();
    player.x = spawnX;
    player.y = spawnY;
    player.animation = "idle";
    player.finished = false;
    player.finishRank = 0;
    player.result = "";
    player.flipX = false;
    player.tint = this.getUniqueTint();
    player.setHealth(player.maxHealth);

    // Add player to state
    this.state.players.set(client.sessionId, player);

    console.log(
      `Player ${client.sessionId} spawned at (${player.x}, ${player.y})`
    );

    // Reassign all spawn positions if in lobby (ensures proper spacing)
    if (!this.state.gameStarted) {
      this.assignSpawnPositions();
    }

    if (!this.state.adminId) {
      this.state.adminId = client.sessionId;
      console.log("Admin assigned:", client.sessionId);
    }
  }

  private handlePlayerMovement(client: Client, payload: any) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    // In lobby or game ended, only allow vertical movement (jumping in place)
    if (!this.state.gameStarted || this.state.gameEnded) {
      if (typeof payload.y === "number") {
        player.y = Math.max(this.SPAWN_Y, payload.y);
      }
      if (typeof payload.animation === "string") {
        player.animation = payload.animation;
      }
      return;
    }

    // During game, player must be alive
    if (player.health <= 0) return;

    // Validate and apply position updates
    if (typeof payload.x === "number" && Number.isFinite(payload.x)) {
      player.x = payload.x;
    }

    if (typeof payload.y === "number" && Number.isFinite(payload.y)) {
      player.y = payload.y;
    }

    if (typeof payload.flipX === "boolean") {
      player.flipX = payload.flipX;
    }

    if (typeof payload.animation === "string") {
      player.animation = payload.animation;
    }
  }

  private getUniqueTint(): number {
    if (this.tintPalette.length === 0) {
      return 0xffffff;
    }

    // Try to get an unused tint first
    const availableTints = this.tintPalette.filter(
      (tint) => !this.usedTints.has(tint)
    );

    let selectedTint: number;
    if (availableTints.length > 0) {
      const index = Math.floor(Math.random() * availableTints.length);
      selectedTint = availableTints[index];
    } else {
      // All tints used, reset and pick random
      this.usedTints.clear();
      const index = Math.floor(Math.random() * this.tintPalette.length);
      selectedTint = this.tintPalette[index];
    }

    this.usedTints.add(selectedTint);
    return selectedTint;
  }

  onLeave(client: Client, consented: boolean) {
    console.log(
      client.sessionId,
      "left!",
      consented ? "(consented)" : "(disconnected)",
      "Remaining players:",
      this.state.players.size - 1
    );

    const player = this.state.players.get(client.sessionId);
    if (player) {
      this.usedTints.delete(player.tint);
    }

    this.state.players.delete(client.sessionId);
    this.finishOrder = this.finishOrder.filter((id) => id !== client.sessionId);

    if (client.sessionId === this.state.adminId) {
      this.assignNewAdmin();
    }

    if (!this.state.gameStarted) {
      this.assignSpawnPositions();
    }

    this.checkForGameCompletion();
  }

  onDispose() {
    console.log("room", this.roomId, "disposing...");
    this.clearCountdown();
  }

  private applyMoveCost(client: Client, payload: { amount?: number }) {
    const player = this.state.players.get(client.sessionId);
    if (!player) {
      return;
    }

    if (!this.state.gameStarted || this.state.gameEnded) {
      return;
    }

    const requested =
      typeof payload?.amount === "number"
        ? Math.floor(payload.amount)
        : this.MOVE_COST;
    const amount = Math.max(0, Math.min(this.MOVE_COST, requested));

    if (amount <= 0) {
      return;
    }

    if (player.health < amount) {
      return;
    }

    player.setHealth(player.health - amount);
  }

  private applyHeal(client: Client, payload: { amount?: number }) {
    const player = this.state.players.get(client.sessionId);
    if (!player) {
      return;
    }

    if (!this.state.gameStarted || this.state.gameEnded) {
      return;
    }

    const requested =
      typeof payload?.amount === "number" ? Math.floor(payload.amount) : 0;
    const amount = Math.max(0, Math.min(this.HEAL_LIMIT, requested));

    if (amount <= 0) {
      return;
    }

    if (player.health >= player.maxHealth) {
      return;
    }

    const nextHealth = Math.min(player.maxHealth, player.health + amount);
    player.setHealth(nextHealth);
  }

  private handleStartGame(client: Client) {
    // Only admin can start
    if (client.sessionId !== this.state.adminId) {
      console.warn("Non-admin tried to start game:", client.sessionId);
      return;
    }

    // Can't start if already running
    if (this.state.gameStarted && !this.state.gameEnded) {
      console.warn("Game already started");
      return;
    }

    // Check minimum players
    if (this.state.players.size < this.MIN_PLAYERS_TO_START) {
      console.warn(
        `Not enough players. Need ${this.MIN_PLAYERS_TO_START}, have ${this.state.players.size}`
      );
      return;
    }

    console.log("Starting game with", this.state.players.size, "players");

    this.state.gameStarted = true;
    this.state.gameEnded = false;
    this.finishOrder = [];
    this.state.countdown = this.GAME_DURATION_SECONDS;

    this.state.players.forEach((player) => {
      player.finished = false;
      player.finishRank = 0;
      player.result = "";
      player.score = 0;
      player.setHealth(player.maxHealth);
      player.animation = "idle";
    });

    this.assignSpawnPositions(true);

    // Regenerate coins for the new game
    this.generateCoins();

    this.clearCountdown();
    this.countdownInterval = setInterval(() => {
      if (this.state.countdown > 0) {
        this.state.countdown -= 1;
        this.broadcast("TIMER_UPDATE", { countdown: this.state.countdown });
      }

      if (this.state.countdown <= 0) {
        this.finalizeGame(true);
      }
    }, 1000);

    this.broadcast("GAME_START", {
      countdown: this.state.countdown,
    });
  }

  private handlePlayerFinished(client: Client) {
    if (!this.state.gameStarted || this.state.gameEnded) {
      return;
    }

    const player = this.state.players.get(client.sessionId);
    if (!player) {
      return;
    }

    if (player.finished) {
      return;
    }

    player.finished = true;
    player.finishRank = this.finishOrder.length + 1;
    player.result = "finished";
    this.finishOrder.push(client.sessionId);

    this.checkForGameCompletion();
  }

  private checkForGameCompletion() {
    if (!this.state.gameStarted || this.state.gameEnded) {
      return;
    }

    const totalPlayers = this.state.players.size;
    if (totalPlayers === 0) {
      this.finalizeGame(false);
      return;
    }

    const finishedCount = this.finishOrder.length;
    if (finishedCount > 0 && finishedCount >= totalPlayers) {
      this.finalizeGame(false);
    }
  }

  private finalizeGame(timeExpired: boolean) {
    if (this.state.gameEnded) {
      return;
    }

    this.clearCountdown();
    this.state.gameEnded = true;
    this.state.gameStarted = false;
    this.state.countdown = 0;

    const rankings: Array<{
      sessionId: string;
      rank: number;
      result: string;
    }> = [];

    const finishedSet = new Set<string>(this.finishOrder);

    this.finishOrder.forEach((sessionId, index) => {
      const player = this.state.players.get(sessionId);
      if (player) {
        player.finishRank = index + 1;
        player.result = index === 0 ? "winner" : "finished";
        player.finished = true;
      }
      rankings.push({
        sessionId,
        rank: index + 1,
        result: index === 0 ? "winner" : "finished",
      });
    });

    Array.from(this.state.players.keys())
      .filter((sessionId) => !finishedSet.has(sessionId))
      .forEach((sessionId) => {
        const player = this.state.players.get(sessionId);
        const rank = rankings.length + 1;
        const result = timeExpired ? "timeout" : "lost";
        if (player) {
          player.finishRank = rank;
          player.result = result;
          player.finished = true;
        }
        rankings.push({ sessionId, rank, result });
      });

    const winnerId = this.finishOrder.length > 0 ? this.finishOrder[0] : null;

    this.assignSpawnPositions();

    this.broadcast("GAME_RESULTS", {
      winnerId,
      rankings,
      timeExpired,
    });

    this.finishOrder = [];
  }

  private clearCountdown() {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = undefined;
    }
  }

  private assignNewAdmin() {
    const nextAdmin = Array.from(this.state.players.keys())[0] ?? "";
    this.state.adminId = nextAdmin;
  }

  private assignSpawnPositions(force = false) {
    if (!force && this.state.gameStarted) {
      return;
    }

    let index = 0;
    this.state.players.forEach((player) => {
      player.x = this.SPAWN_BASE_X + index * this.SPAWN_SPACING;
      player.y = this.SPAWN_Y;
      index += 1;
    });
  }

  private generateCoins() {
    // Clear existing coins
    this.state.coins.clear();
    this.coinIdCounter = 0;

    const variants = [
      { type: "gold", healPercent: 0.1 },
      { type: "red", healPercent: 0.15 },
    ];

    const minHorizontalSpacing = this.TILE_WIDTH * 6;
    const maxCoins = 22;

    // Calculate finish line position (same as frontend calculation)
    // finishLineX = mapWidth - (tileWidth * 4)
    const mapWidthPixels = this.MAP_WIDTH_TILES * this.TILE_WIDTH;
    const finishLineX = Math.max(128, mapWidthPixels - this.TILE_WIDTH * 4);

    // Ensure coins end before the finish line (leave 6 tiles buffer)
    const maxCoinX = finishLineX - this.TILE_WIDTH * 6;
    const maxColumn = Math.floor(maxCoinX / this.TILE_WIDTH);

    const coinPositions: Array<{ x: number; y: number; variantIndex: number }> =
      [];

    // Generate coin positions with spacing and proper Y positions
    // Start after spawn area (column 10) and end before finish line
    for (let column = 10; column < maxColumn; column++) {
      // Random chance to skip
      if (Math.random() < 0.65) {
        continue;
      }

      const worldX = column * this.TILE_WIDTH + this.TILE_WIDTH / 2;

      // Check spacing
      if (
        coinPositions.some(
          (pos) => Math.abs(pos.x - worldX) < minHorizontalSpacing
        )
      ) {
        continue;
      }

      // Pick a ground Y position that makes sense
      // Use SPAWN_Y as base and add some variation for platforms
      const groundYOptions = this.GROUND_Y_POSITIONS;
      const groundY =
        groundYOptions[Math.floor(Math.random() * groundYOptions.length)];

      // Position coin above the ground tile
      const coinY = groundY - this.TILE_HEIGHT * 1.5;

      coinPositions.push({
        x: worldX,
        y: coinY,
        variantIndex: Math.floor(Math.random() * variants.length),
      });

      if (coinPositions.length >= maxCoins) {
        break;
      }
    }

    // Create coins in state
    coinPositions.forEach((pos) => {
      const variant = variants[pos.variantIndex];
      const coin = new Coin();
      coin.x = pos.x;
      coin.y = pos.y;
      coin.variant = variant.type;
      coin.healPercent = variant.healPercent;

      const coinId = `coin_${this.coinIdCounter++}`;
      this.state.coins.set(coinId, coin);
    });

    console.log(
      `Generated ${this.state.coins.size} coins (finish line at ${finishLineX}px, max coin at ${maxCoinX}px)`
    );
  }

  private handleCoinCollection(client: Client, payload: { coinId: string }) {
    const coinId = payload?.coinId;
    if (!coinId || typeof coinId !== "string") {
      return;
    }

    const coin = this.state.coins.get(coinId);
    if (!coin) {
      // Coin already collected
      return;
    }

    const player = this.state.players.get(client.sessionId);
    if (!player) {
      return;
    }

    // Only allow collection during active game
    if (!this.state.gameStarted || this.state.gameEnded) {
      return;
    }

    // Apply heal to player
    const healAmount = Math.floor(coin.healPercent * player.maxHealth);
    const nextHealth = Math.min(player.maxHealth, player.health + healAmount);
    player.setHealth(nextHealth);

    // Increment player score
    const coinPoints = coin.variant === "gold" ? 10 : 20;
    player.score += coinPoints;

    // Remove coin from state (will sync to all clients)
    this.state.coins.delete(coinId);

    console.log(
      `Player ${client.sessionId} collected coin ${coinId}, healed ${healAmount} HP`
    );
  }
}

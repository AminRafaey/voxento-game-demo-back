import { Room, Client } from "colyseus";
import { MyRoomState } from "../schema/state.schema";
import { Player } from "../schema/player.schema";

export class MyRoom extends Room<MyRoomState> {
  state = new MyRoomState();
  private readonly tintPalette: number[] = [
    0xff6b6b, 0xffd93d, 0x6bc1ff, 0x9c6bff, 0x6bff95, 0xff9ff3,
  ];
  private readonly MOVE_COST = 2;
  private readonly HEAL_LIMIT = 200;

  onCreate(options: any) {
    console.log("MyRoom created!");

    // Handle player input with message type 0
    this.onMessage(0, (client, payload) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (player.health <= 0) return;

      if (typeof payload.x === "number") {
        player.x = payload.x;
      }

      if (typeof payload.y === "number") {
        player.y = payload.y;
      }

      if (typeof payload.flipX === "boolean") {
        player.flipX = payload.flipX;
      }

      if (typeof payload.animation === "string") {
        player.animation = payload.animation;
      }
    });

    this.onMessage("move-cost", (client, payload: { amount?: number }) => {
      this.applyMoveCost(client, payload);
    });

    this.onMessage("heal", (client, payload: { amount?: number }) => {
      this.applyHeal(client, payload);
    });
  }

  onJoin(client: Client, options: any) {
    console.log(client.sessionId, "joined!");

    // Create player at random position
    const player = new Player();
    player.x = 10 + Math.random() * 200;
    player.y = 300; // Start at platform level
    player.animation = "idle";
    player.flipX = false;
    player.tint = this.getRandomTint();
    player.setHealth(player.maxHealth);

    this.state.players.set(client.sessionId, player);
  }

  private getRandomTint(): number {
    if (this.tintPalette.length === 0) {
      return 0xffffff;
    }

    const index = Math.floor(Math.random() * this.tintPalette.length);
    return this.tintPalette[index];
  }

  onLeave(client: Client, consented: boolean) {
    console.log(client.sessionId, "left!");
    this.state.players.delete(client.sessionId);
  }

  onDispose() {
    console.log("room", this.roomId, "disposing...");
  }

  private applyMoveCost(client: Client, payload: { amount?: number }) {
    const player = this.state.players.get(client.sessionId);
    if (!player) {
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
}

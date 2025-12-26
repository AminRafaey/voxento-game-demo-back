import { Schema, type } from "@colyseus/schema";

export class Player extends Schema {
  @type("number") x: number;
  @type("number") y: number;
  @type("string") animation: string = "idle";
  @type("boolean") flipX: boolean = false;
  @type("number") tint: number = 0xffffff;
  @type("uint16")
  public maxHealth: number = 1000;

  @type("uint16")
  public health: number = 1000;

  @type("boolean")
  public finished: boolean = false;

  @type("uint16")
  public finishRank: number = 0;

  @type("string")
  public result: string = "";

  @type("uint16")
  public score: number = 0;

  public setHealth(next: number) {
    this.health = Math.max(0, Math.min(this.maxHealth, Math.floor(next)));
  }
}

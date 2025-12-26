import { Schema, type } from "@colyseus/schema";

export class Coin extends Schema {
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("string") variant: string = "gold"; // "gold" or "red"
  @type("number") healPercent: number = 0.1;
}

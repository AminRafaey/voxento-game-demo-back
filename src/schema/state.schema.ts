import { Schema, type, MapSchema } from "@colyseus/schema";
import { Player } from "./player.schema";
import { Coin } from "./coin.schema";

export class MyRoomState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Coin }) coins = new MapSchema<Coin>();
  @type("boolean") gameStarted: boolean = false;
  @type("boolean") gameEnded: boolean = false;
  @type("string") adminId: string = "";
  @type("uint16") countdown: number = 0;
}

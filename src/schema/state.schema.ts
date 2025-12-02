import { Schema, type, MapSchema } from "@colyseus/schema";
import { Player } from "./player.schema";

export class MyRoomState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
}

import type { IDish } from "./IDish";
import type { ISide } from "../service/sidesService";

export interface ICartItem extends IDish {
    quantity: number;
    selectedSides: ISide[];
}

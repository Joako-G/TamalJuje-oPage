import type { ISide } from "../service/sidesService";

export interface IDish {
    id: string,
    name: string,
    description: string,
    price: number,
    enabled: boolean,
    image_url: string,
    menu_day: boolean,
    // Optional default sides (guarniciones) for the dish
    sides?: ISide[],
    allows_extra_side?: boolean;
    side_selection: 'NONE' | 'REQUIRED';
    max_standard_sides: 0 | 1 | 2;
}

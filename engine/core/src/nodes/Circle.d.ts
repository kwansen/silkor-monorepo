import { Ellipse, type EllipseOptions } from './Ellipse.js';
export interface CircleOptions extends EllipseOptions {
    radius?: number;
}
export declare class Circle extends Ellipse {
    constructor(options?: CircleOptions);
    get radius(): number;
    set radius(value: number);
}

import { ShapeNode, type ShapeNodeOptions } from './ShapeNode.js';
export interface RectOptions extends ShapeNodeOptions {
    radius?: number | [number, number, number, number];
}
export declare class Rect extends ShapeNode {
    radius: number | [number, number, number, number];
    constructor(options?: RectOptions);
    static buildPath(ctx: CanvasRenderingContext2D, width: number, height: number, radius: number | [number, number, number, number]): void;
    protected buildPath(ctx: CanvasRenderingContext2D): void;
}

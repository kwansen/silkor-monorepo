import { ShapeNode, type ShapeNodeOptions } from './ShapeNode.js';
export interface ParallelogramOptions extends ShapeNodeOptions {
    skew?: number | null;
}
export declare class Parallelogram extends ShapeNode {
    skew: number | null;
    constructor(options?: ParallelogramOptions);
    static points(width: number, height: number, skew: number): {
        x: number;
        y: number;
    }[];
    static buildPath(ctx: CanvasRenderingContext2D, width: number, height: number, skew: number): void;
    private offset;
    protected buildPath(ctx: CanvasRenderingContext2D): void;
    hitTest(worldX: number, worldY: number): boolean;
}

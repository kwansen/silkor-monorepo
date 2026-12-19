import { ShapeNode, type ShapeNodeOptions } from './ShapeNode.js';
type TriangleDirection = 'up' | 'down' | 'left' | 'right';
export interface TriangleOptions extends ShapeNodeOptions {
    direction?: TriangleDirection;
}
export declare class Triangle extends ShapeNode {
    direction: TriangleDirection;
    constructor(options?: TriangleOptions);
    static points(width: number, height: number, direction?: TriangleDirection): {
        x: number;
        y: number;
    }[];
    static buildPath(ctx: CanvasRenderingContext2D, width: number, height: number, direction?: TriangleDirection): void;
    protected buildPath(ctx: CanvasRenderingContext2D): void;
    hitTest(worldX: number, worldY: number): boolean;
}
export {};

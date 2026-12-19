import { ShapeNode, type ShapeNodeOptions } from './ShapeNode.js';
export interface EllipseOptions extends ShapeNodeOptions {
}
export declare class Ellipse extends ShapeNode {
    static buildPath(ctx: CanvasRenderingContext2D, width: number, height: number): void;
    static containsPoint(width: number, height: number, x: number, y: number): boolean;
    protected buildPath(ctx: CanvasRenderingContext2D): void;
    hitTest(worldX: number, worldY: number): boolean;
}

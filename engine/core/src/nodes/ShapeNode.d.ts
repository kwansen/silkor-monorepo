import { Node, type NodeOptions } from '../Node.js';
export interface ShapeNodeOptions extends NodeOptions {
    fill?: string;
    stroke?: string;
    lineWidth?: number;
}
export declare abstract class ShapeNode extends Node {
    fill: string;
    stroke: string;
    lineWidth: number;
    constructor(options?: ShapeNodeOptions);
    protected abstract buildPath(ctx: CanvasRenderingContext2D): void;
    render(ctx: CanvasRenderingContext2D): void;
    protected static pointInConvexPolygon(px: number, py: number, points: {
        x: number;
        y: number;
    }[]): boolean;
}

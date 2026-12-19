import { Node, type NodeOptions, type Bounds } from "../Node.js";
export interface EdgePoint {
    x: number;
    y: number;
}
export interface PathSegment {
    to: EdgePoint;
}
export type EdgeShape = "bezier" | "path" | "rPath";
export interface EdgeOptions extends NodeOptions {
    from?: EdgePoint;
    to?: EdgePoint;
    shape?: EdgeShape;
    segments?: PathSegment[];
    color?: string;
    lineWidth?: number;
    cornerRadius?: number;
}
export declare class Edge extends Node {
    from: EdgePoint;
    to: EdgePoint;
    shape: EdgeShape;
    segments: PathSegment[];
    color: string;
    lineWidth: number;
    cornerRadius: number;
    constructor(options?: EdgeOptions);
    getEndpoints(): {
        from: EdgePoint;
        to: EdgePoint;
    };
    getBounds(): Bounds;
    render(ctx: CanvasRenderingContext2D): void;
    protected renderBezier(ctx: CanvasRenderingContext2D): void;
    protected renderPath(ctx: CanvasRenderingContext2D): void;
    protected renderRPath(ctx: CanvasRenderingContext2D): void;
}
export declare function pointsBounds(pts: EdgePoint[], pad: number, world: DOMMatrix): Bounds;

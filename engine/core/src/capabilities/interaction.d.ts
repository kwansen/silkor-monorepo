import type { Node } from "../Node.js";
export interface Point {
    x: number;
    y: number;
}
export interface PointerHandlers {
    onDown?: (e: MouseEvent, world: Point) => void;
    onCanvasMove?: (e: MouseEvent, world: Point) => void;
    onCanvasLeave?: () => void;
    onWindowMove?: (e: MouseEvent, world: Point) => void;
    onWindowUp?: (e: MouseEvent, world: Point) => void;
    onKeydown?: (e: KeyboardEvent) => void;
}
export interface PointerCapability {
    bind(canvas: HTMLCanvasElement, handlers: PointerHandlers): () => void;
}
export declare const POINTER_CAPABILITY: import("../Capability.js").CapabilityKey<PointerCapability>;
export interface CanvasClickCapability {
    onBlankClick(handler: ((e: MouseEvent) => void) | null): void;
    onNodeClick(node: Node, handler: ((node: Node) => void) | null): void;
}
export declare const CANVAS_CLICK_CAPABILITY: import("../Capability.js").CapabilityKey<CanvasClickCapability>;

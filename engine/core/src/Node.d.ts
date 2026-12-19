export interface NodeOptions {
    id?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    visible?: boolean;
    collapsed?: boolean;
    opacity?: number;
    scaleX?: number;
    scaleY?: number;
    rotation?: number;
    originX?: number;
    originY?: number;
    skewX?: number;
    skewY?: number;
    shadowColor?: string;
    shadowBlur?: number;
    shadowOffsetX?: number;
    shadowOffsetY?: number;
}
export interface Bounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}
export type NodeChangeType = 'change' | 'add' | 'remove';
export interface NodeChangeEvent {
    node: Node;
    type: NodeChangeType;
    prop?: string;
}
export declare abstract class Node {
    id: string | null;
    parent: Node | null;
    private _children;
    get children(): readonly Node[];
    x: number;
    y: number;
    width: number;
    height: number;
    autoWidth: boolean;
    autoHeight: boolean;
    visible: boolean;
    collapsed: boolean;
    opacity: number;
    scaleX: number;
    scaleY: number;
    rotation: number;
    originX: number;
    originY: number;
    skewX: number;
    skewY: number;
    shadowColor: string;
    shadowBlur: number;
    shadowOffsetX: number;
    shadowOffsetY: number;
    constructor(options?: NodeOptions);
    protected assignOptions(options: object): void;
    add(node: Node): void;
    private isAncestorOf;
    remove(node: Node): void;
    attachChild(node: Node, index: number): void;
    detachChild(node: Node): void;
    private changeSubs;
    onChange(cb: (e: NodeChangeEvent) => void): () => void;
    markChanged(prop?: string): void;
    private dispatchChange;
    abstract render(ctx: CanvasRenderingContext2D): void;
    private _ltCache;
    private _ltFp;
    private _ltInvCache;
    get localTransform(): DOMMatrix;
    get localTransformInverse(): DOMMatrix;
    getWorldTransform(): DOMMatrix;
    getWorldPoint(): {
        x: number;
        y: number;
    };
    getBounds(): Bounds;
    hitTest(worldX: number, worldY: number): boolean;
    hitNode(px: number, py: number): Node | null;
}

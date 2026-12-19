import type { CapabilityKey } from "../Capability.js";
export interface MarqueeRect {
    x: number;
    y: number;
    width: number;
    height: number;
}
export interface SelectionChange<T> {
    added: T[];
    removed: T[];
    items: readonly T[];
}
export interface SelectionCapability<T> {
    readonly items: readonly T[];
    has(item: T): boolean;
    set(items: readonly T[]): void;
    clear(): void;
    onChange: ((change: SelectionChange<T>) => void) | null;
    hitRect: (rect: MarqueeRect) => T[];
    beginMarquee(e: MouseEvent): void;
    readonly marqueeActive: boolean;
    onMarqueeStart: (() => void) | null;
    onMarqueeMove: ((rect: MarqueeRect, hits: T[]) => void) | null;
    onMarqueeEnd: ((rect: MarqueeRect | null, hits: T[]) => void) | null;
}
export declare function selectionCapabilityKey<T>(): CapabilityKey<SelectionCapability<T>>;

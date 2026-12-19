import type { Bounds } from "../Node.js";
export interface ViewportCapability {
    beginPan(e: MouseEvent): void;
    fit(bounds: Bounds, padding?: number): void;
    center(bounds: Bounds): void;
}
export declare const VIEWPORT_CAPABILITY: import("../Capability.js").CapabilityKey<ViewportCapability>;

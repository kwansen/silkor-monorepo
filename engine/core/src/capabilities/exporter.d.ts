import type { Node } from "../Node.js";
export interface ExportOptions {
    padding?: number;
    scale?: number;
    background?: string;
    type?: string;
}
export interface ExporterCapability {
    export(nodes: Node[], options?: ExportOptions): Promise<Blob>;
}
export declare const EXPORT_CAPABILITY: import("../Capability.js").CapabilityKey<ExporterCapability>;
